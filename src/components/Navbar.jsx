import { useState, useEffect } from 'react';
import { ShoppingBag, Menu, X, Mail, Sun, Moon, Package } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { getBatchStatus } from '../utils/batchSchedule';

const NAV_LINKS = [
  { label: 'Ready-made', href: '#ready-made' },
  { label: 'Customize', href: '#customize' },
  { label: 'Design vault', href: '#design-vault' },
  { label: 'Fit visualizer', href: '#fit-visualizer' },
  { label: 'How it works', href: '#how-it-works' },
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
  } = useStore();
  const [batch, setBatch] = useState(() => getBatchStatus());
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const isDark = theme === 'dark';

  useEffect(() => {
    const id = window.setInterval(() => {
      setBatch(getBatchStatus());
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  return (
    <>
      {/* Top Batch Announcement Bar */}
      <div className="bg-black dark:bg-[#050608] text-[#F7F7F5] text-xs sm:text-[13px] border-b border-white/10 dark:border-[#282C36]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <div className="flex items-center gap-2.5">
            <span
              className="inline-block w-2 h-2 rounded-full bg-[#10B981] shrink-0"
              aria-hidden="true"
            />
            <span className="font-medium leading-snug">
              {storeSettings.announcementOverride || batch.statusText}
            </span>
          </div>
          <div className="flex items-center gap-2 text-[#D4D7D1] tnum shrink-0">
            <span>Batch {batch.batchNumber} closes in</span>
            <span className="font-semibold text-white bg-white/10 px-2 py-0.5 rounded">
              {batch.countdownLabel}
            </span>
          </div>
        </div>
      </div>

      {/* Main Sticky Navbar */}
      <header className="sticky top-0 z-40 bg-[#F7F7F5]/95 dark:bg-[#0A0B0E]/92 backdrop-blur-sm border-b border-[#D4D7D1] dark:border-[#282C36] transition-colors duration-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          {/* Brand Wordmark */}
          <a
            href="#top"
            className="inline-flex items-center gap-2 text-black dark:text-[#F5F6F3] group"
            aria-label="MakeIt home"
          >
            <svg
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden="true"
              className="shrink-0"
            >
              <rect
                x="2"
                y="2"
                width="20"
                height="20"
                rx="4"
                stroke="currentColor"
                strokeWidth="2"
              />
              <path
                d="M6.5 16.5L11 7.5L14 14L17.5 7.5"
                stroke="#1F4BFF"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span className="font-display text-xl sm:text-2xl font-extrabold tracking-tight">
              MakeIt
            </span>
          </a>

          {/* Desktop Nav */}
          <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-7">
            {NAV_LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                className="text-sm font-medium text-[#4B4F56] dark:text-[#A0A6B2] hover:text-black dark:hover:text-[#F5F6F3] transition-colors py-1"
              >
                {link.label}
              </a>
            ))}
          </nav>

          {/* Actions */}
          <div className="flex items-center gap-2">
            {/* Light / Dark Mode Toggle */}
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              aria-pressed={isDark}
              title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              className="inline-flex items-center justify-center w-9 h-9 rounded-full border border-[#D4D7D1] dark:border-[#282C36] bg-white dark:bg-[#191C23] text-black dark:text-[#F5F6F3] hover:border-black dark:hover:border-[#F5F6F3] transition-colors cursor-pointer shrink-0"
            >
              {isDark ? (
                <Sun className="w-4 h-4 text-[#FACC15]" aria-hidden="true" />
              ) : (
                <Moon className="w-4 h-4 text-[#4B4F56]" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setOrderTrackerOpen(true)}
              aria-label="Track your stitch order status"
              className={`hidden sm:inline-flex items-center gap-1.5 px-3 py-2 rounded-full border text-xs sm:text-sm font-semibold transition-colors cursor-pointer shrink-0 ${
                activeTrackedOrder?.status === 'processing'
                  ? 'border-[#1F4BFF] bg-[#1F4BFF]/10 dark:bg-[#1F4BFF]/20 text-[#1438CC] dark:text-[#93B4FF]'
                  : activeTrackedOrder?.status === 'completed'
                  ? 'border-[#0D7A4F] dark:border-[#10B981]/60 bg-[#0D7A4F]/10 dark:bg-[#10B981]/15 text-[#0D7A4F] dark:text-[#34D399]'
                  : 'border-[#D4D7D1] dark:border-[#282C36] bg-white dark:bg-[#191C23] text-black dark:text-[#F5F6F3] hover:border-black dark:hover:border-[#F5F6F3]'
              }`}
            >
              {activeTrackedOrder?.status === 'processing' ? (
                <span
                  className="w-2 h-2 rounded-full bg-[#1F4BFF] dark:bg-[#608CFF] animate-pulse shrink-0"
                  aria-hidden="true"
                />
              ) : activeTrackedOrder?.status === 'completed' ? (
                <span
                  className="w-2 h-2 rounded-full bg-[#0D7A4F] dark:bg-[#10B981] shrink-0"
                  aria-hidden="true"
                />
              ) : (
                <Package className="w-3.5 h-3.5 text-[#4B4F56] dark:text-[#A0A6B2] shrink-0" aria-hidden="true" />
              )}
              <span>
                {activeTrackedOrder?.status === 'processing'
                  ? 'Stitching now'
                  : activeTrackedOrder?.status === 'completed'
                  ? 'Order ready'
                  : 'Track order'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setEmailModalOpen(true)}
              aria-label={userEmail ? `Signed in as ${userEmail}` : 'Sign in with email'}
              className={`hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border text-sm font-semibold transition-colors cursor-pointer max-w-[190px] ${
                userEmail
                  ? 'border-[#0D7A4F] dark:border-[#10B981]/60 bg-[#0D7A4F]/10 dark:bg-[#10B981]/15 text-black dark:text-[#F5F6F3] hover:bg-[#0D7A4F]/15 dark:hover:bg-[#10B981]/25'
                  : 'border-[#D4D7D1] dark:border-[#282C36] bg-white dark:bg-[#191C23] text-black dark:text-[#F5F6F3] hover:border-black dark:hover:border-[#F5F6F3]'
              }`}
            >
              <Mail
                className={`w-3.5 h-3.5 shrink-0 ${
                  userEmail
                    ? 'text-[#0D7A4F] dark:text-[#10B981]'
                    : 'text-[#4B4F56] dark:text-[#A0A6B2]'
                }`}
                aria-hidden="true"
              />
              <span className="truncate">{userEmail || 'Sign in'}</span>
            </button>

            <button
              type="button"
              onClick={() => setCartOpen(true)}
              aria-label={`Open shopping bag with ${itemCount} items`}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-full border border-black dark:border-[#F5F6F3] text-sm font-semibold text-black dark:text-[#F5F6F3] hover:bg-black hover:text-white dark:hover:bg-[#F5F6F3] dark:hover:text-[#0A0B0E] transition-colors cursor-pointer"
            >
              <ShoppingBag className="w-4 h-4" aria-hidden="true" />
              <span>Bag</span>
              <span
                className={`tnum inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full text-xs font-bold ${
                  itemCount > 0
                    ? 'bg-[#1F4BFF] text-white'
                    : 'bg-[#EAECE8] dark:bg-[#232732] text-black dark:text-[#F5F6F3]'
                }`}
              >
                {itemCount}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-expanded={mobileMenuOpen}
              aria-label="Toggle navigation menu"
              className="md:hidden inline-flex items-center justify-center w-10 h-10 rounded border border-[#D4D7D1] dark:border-[#282C36] text-black dark:text-[#F5F6F3] hover:bg-[#EAECE8] dark:hover:bg-[#191C23] transition-colors cursor-pointer"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Nav Drawer */}
        {mobileMenuOpen && (
          <nav
            aria-label="Mobile navigation"
            className="md:hidden border-t border-[#D4D7D1] dark:border-[#282C36] bg-[#F7F7F5] dark:bg-[#0A0B0E] px-4 py-3"
          >
            <div className="flex flex-col gap-1">
              {NAV_LINKS.map((link) => (
                <a
                  key={link.href}
                  href={link.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className="px-3 py-2.5 rounded text-base font-medium text-black dark:text-[#F5F6F3] hover:bg-[#EAECE8] dark:hover:bg-[#191C23] transition-colors"
                >
                  {link.label}
                </a>
              ))}
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setOrderTrackerOpen(true);
                }}
                className="mt-1 px-3 py-2.5 rounded text-left text-base font-semibold text-black dark:text-[#F5F6F3] hover:bg-[#EAECE8] dark:hover:bg-[#191C23] transition-colors cursor-pointer inline-flex items-center gap-2"
              >
                <Package className="w-4 h-4 text-[#1F4BFF] dark:text-[#608CFF]" aria-hidden="true" />
                <span>
                  {activeTrackedOrder?.status === 'processing'
                    ? `Order ${activeTrackedOrder.order_number}: Stitching now`
                    : activeTrackedOrder?.status === 'completed'
                    ? `Order ${activeTrackedOrder.order_number}: Completed & ready`
                    : 'Track my order'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setEmailModalOpen(true);
                }}
                className="mt-1 px-3 py-2.5 rounded text-left text-base font-semibold text-black dark:text-[#F5F6F3] hover:bg-[#EAECE8] dark:hover:bg-[#191C23] transition-colors cursor-pointer truncate"
              >
                {userEmail ? `Email: ${userEmail}` : 'Sign in with email'}
              </button>
              <button
                type="button"
                onClick={toggleTheme}
                className="px-3 py-2.5 rounded text-left text-base font-semibold text-black dark:text-[#F5F6F3] hover:bg-[#EAECE8] dark:hover:bg-[#191C23] transition-colors cursor-pointer inline-flex items-center gap-2"
              >
                {isDark ? (
                  <>
                    <Sun className="w-4 h-4 text-[#FACC15]" aria-hidden="true" />
                    <span>Switch to light mode</span>
                  </>
                ) : (
                  <>
                    <Moon className="w-4 h-4 text-[#4B4F56]" aria-hidden="true" />
                    <span>Switch to dark mode</span>
                  </>
                )}
              </button>
            </div>
          </nav>
        )}
      </header>

      {/* Live Customer Order Status Strip (shown automatically when an active order is queued, stitching, or completed) */}
      {activeTrackedOrder && activeTrackedOrder.status !== 'delivered' && (
        <div
          className={`border-b text-xs sm:text-sm transition-colors ${
            activeTrackedOrder.status === 'processing'
              ? 'bg-[#1F4BFF] text-white border-[#1438CC]'
              : activeTrackedOrder.status === 'completed'
              ? 'bg-[#0D7A4F] text-white border-[#095C3B]'
              : 'bg-[#EAECE8] dark:bg-[#161920] text-black dark:text-[#F5F6F3] border-[#D4D7D1] dark:border-[#282C36]'
          }`}
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${
                  activeTrackedOrder.status === 'processing'
                    ? 'bg-white animate-pulse'
                    : activeTrackedOrder.status === 'completed'
                    ? 'bg-[#86EFAC]'
                    : 'bg-[#F59E0B]'
                }`}
                aria-hidden="true"
              />
              <span className="font-semibold truncate tnum">
                Order {activeTrackedOrder.order_number}: {activeTrackedOrder.status_message}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setOrderTrackerOpen(true)}
              className={`px-3 py-1 rounded-full text-xs font-bold shrink-0 transition-colors cursor-pointer ${
                activeTrackedOrder.status === 'processing' || activeTrackedOrder.status === 'completed'
                  ? 'bg-white text-black hover:bg-white/90'
                  : 'bg-black dark:bg-[#F5F6F3] text-white dark:text-[#0A0B0E] hover:bg-[#1F4BFF]'
              }`}
            >
              View live progress
            </button>
          </div>
        </div>
      )}
    </>
  );
}
