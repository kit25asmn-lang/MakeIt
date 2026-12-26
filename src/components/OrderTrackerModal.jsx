import { useState, useEffect } from 'react';
import {
  X,
  Search,
  RefreshCw,
  Check,
  Package,
  Sparkles,
  CheckCircle2,
  Truck,
  Loader2,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { formatNPR } from '../data/garments';

const TRACK_STEPS = [
  {
    id: 'pending',
    label: 'Order received',
    detail: 'Queued for Friday batch',
    Icon: Package,
  },
  {
    id: 'processing',
    label: 'Being stitched',
    detail: 'In embroidery production',
    Icon: Sparkles,
  },
  {
    id: 'completed',
    label: 'Completed',
    detail: 'Checked & ready for drop',
    Icon: CheckCircle2,
  },
  {
    id: 'delivered',
    label: 'Delivered',
    detail: 'Handed off at your door',
    Icon: Truck,
  },
];

function formatRelativeTimestamp(isoStr) {
  if (!isoStr) return '';
  try {
    const dt = new Date(isoStr);
    if (Number.isNaN(dt.getTime())) return '';
    return dt.toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export function OrderTrackerModal() {
  const {
    orderTrackerOpen,
    setOrderTrackerOpen,
    userEmail,
    trackedOrders,
    trackingLoading,
    refreshTrackedOrders,
  } = useStore();

  const [lookupInput, setLookupInput] = useState('');
  const [lookupError, setLookupError] = useState('');
  const [hasSearchedManually, setHasSearchedManually] = useState(false);

  useEffect(() => {
    if (!orderTrackerOpen) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    if (!lookupInput && userEmail) {
      setLookupInput(userEmail);
    }
    refreshTrackedOrders({ silent: false });

    const onKeyDown = (e) => {
      if (e.key === 'Escape') setOrderTrackerOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [orderTrackerOpen, userEmail, refreshTrackedOrders, setOrderTrackerOpen]);

  if (!orderTrackerOpen) return null;

  const handleLookup = async (e) => {
    e.preventDefault();
    const raw = lookupInput.trim();
    if (!raw) {
      setLookupError('Enter your email address or order number (e.g. MI-B52-4821).');
      return;
    }
    setLookupError('');
    setHasSearchedManually(true);
    if (raw.includes('@')) {
      await refreshTrackedOrders({ email: raw, silent: false });
    } else {
      await refreshTrackedOrders({ orderNumber: raw, silent: false });
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-labelledby="order-tracker-heading"
    >
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/55 backdrop-blur-[2px]"
        onClick={() => setOrderTrackerOpen(false)}
        aria-hidden="true"
      />

      {/* Slide-over Panel */}
      <aside className="relative z-10 w-full max-w-lg bg-[#F7F7F5] dark:bg-[#0F1116] h-full flex flex-col border-l border-[#D4D7D1] dark:border-[#282C36] shadow-2xl">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#D4D7D1] dark:border-[#282C36] bg-white dark:bg-[#161920] flex items-center justify-between gap-3">
          <div>
            <h2
              id="order-tracker-heading"
              className="font-display text-lg font-extrabold text-black dark:text-[#F5F6F3]"
            >
              Track your stitch order
            </h2>
            <p className="text-xs text-[#4B4F56] dark:text-[#A0A6B2]">
              Live updates straight from our Kathmandu embroidery floor
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={trackingLoading}
              onClick={() => {
                const raw = lookupInput.trim();
                if (raw && !raw.includes('@')) {
                  refreshTrackedOrders({ orderNumber: raw, silent: false });
                } else {
                  refreshTrackedOrders({ email: raw || userEmail, silent: false });
                }
              }}
              aria-label="Refresh order status"
              className="inline-flex items-center justify-center w-9 h-9 rounded-full border border-[#D4D7D1] dark:border-[#2D323E] text-black dark:text-[#F5F6F3] hover:border-black dark:hover:border-[#F5F6F3] transition-colors cursor-pointer disabled:opacity-50"
            >
              <RefreshCw
                className={`w-4 h-4 ${trackingLoading ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
            </button>
            <button
              type="button"
              onClick={() => setOrderTrackerOpen(false)}
              aria-label="Close order tracker"
              className="w-9 h-9 rounded-full inline-flex items-center justify-center text-black dark:text-[#F5F6F3] hover:bg-[#EAECE8] dark:hover:bg-[#232732] transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Lookup Form */}
        <div className="p-5 border-b border-[#D4D7D1] dark:border-[#282C36] bg-white/70 dark:bg-[#14171E]">
          <form onSubmit={handleLookup} noValidate className="flex gap-2">
            <div className="relative flex-1">
              <Search
                className="w-4 h-4 text-[#4B4F56] dark:text-[#8E95A3] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="text"
                value={lookupInput}
                onChange={(e) => {
                  setLookupInput(e.target.value);
                  if (lookupError) setLookupError('');
                }}
                placeholder="Email or order ID (e.g. MI-B52-4821)"
                aria-label="Look up order by email or order number"
                className="w-full pl-9 pr-3 py-2.5 rounded border border-[#D4D7D1] dark:border-[#2D323E] bg-white dark:bg-[#0D0F14] text-sm text-black dark:text-[#F5F6F3] placeholder:text-[#6B7280] focus:border-black dark:focus:border-[#F5F6F3] focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={trackingLoading}
              className="px-4 py-2.5 rounded bg-black dark:bg-[#F5F6F3] text-white dark:text-[#0A0B0E] text-xs sm:text-sm font-semibold hover:bg-[#1F4BFF] dark:hover:bg-[#1F4BFF] dark:hover:text-white disabled:opacity-60 transition-colors cursor-pointer shrink-0 inline-flex items-center gap-1.5"
            >
              {trackingLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />}
              <span>Check</span>
            </button>
          </form>
          {lookupError && (
            <p role="alert" className="mt-2 text-xs font-medium text-[#DC2626] dark:text-[#F87171]">
              {lookupError}
            </p>
          )}
        </div>

        {/* Orders List */}
        <div className="flex-1 overflow-y-auto px-5 py-5 space-y-4">
          {trackingLoading && trackedOrders.length === 0 ? (
            <div className="py-12 text-center text-sm text-[#4B4F56] dark:text-[#A0A6B2] inline-flex items-center justify-center gap-2 w-full">
              <Loader2 className="w-4 h-4 animate-spin text-[#1F4BFF]" aria-hidden="true" />
              <span>Checking studio production board...</span>
            </div>
          ) : trackedOrders.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <p className="font-display text-lg font-bold text-black dark:text-[#F5F6F3]">
                {hasSearchedManually ? 'No matching order found' : 'No orders linked yet'}
              </p>
              <p className="text-xs sm:text-sm text-[#4B4F56] dark:text-[#A0A6B2] max-w-[34ch] mx-auto">
                {hasSearchedManually
                  ? 'Double-check the email or order number you used at checkout and try again.'
                  : 'Enter the email address or order number from your checkout to see live stitching progress.'}
              </p>
            </div>
          ) : (
            trackedOrders.map((ord) => {
              const stepIndex = Number.isFinite(ord.status_step) ? ord.status_step : 0;
              const isProcessing = ord.status === 'processing';
              const isCompleted = ord.status === 'completed';
              const isDelivered = ord.status === 'delivered';

              const bannerClass = isProcessing
                ? 'bg-[#1F4BFF]/10 dark:bg-[#1F4BFF]/20 border-[#1F4BFF]/35 text-[#1438CC] dark:text-[#93B4FF]'
                : isCompleted
                ? 'bg-[#0D7A4F]/10 dark:bg-[#10B981]/15 border-[#0D7A4F]/35 text-[#0D7A4F] dark:text-[#34D399]'
                : isDelivered
                ? 'bg-black/8 dark:bg-white/10 border-black/20 dark:border-white/20 text-black dark:text-[#F5F6F3]'
                : 'bg-[#F59E0B]/10 dark:bg-[#F59E0B]/15 border-[#F59E0B]/35 text-[#92400E] dark:text-[#FCD34D]';

              return (
                <article
                  key={ord.order_number}
                  className="rounded-md bg-white dark:bg-[#161920] border border-[#D4D7D1] dark:border-[#282C36] p-4 sm:p-5 space-y-4"
                >
                  {/* Order Header */}
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="font-display text-base font-extrabold text-black dark:text-[#F5F6F3] tnum">
                          {ord.order_number}
                        </h3>
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${bannerClass}`}
                        >
                          {isProcessing && (
                            <span
                              className="w-1.5 h-1.5 rounded-full bg-[#1F4BFF] dark:bg-[#608CFF] animate-pulse"
                              aria-hidden="true"
                            />
                          )}
                          <span>{ord.status_label}</span>
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-[#4B4F56] dark:text-[#A0A6B2] tnum">
                        Delivery: {ord.delivery_window}
                        {ord.updated_at ? ` · Updated ${formatRelativeTimestamp(ord.updated_at)}` : ''}
                      </p>
                    </div>
                    <span className="font-display text-base font-extrabold text-black dark:text-[#F5F6F3] tnum shrink-0">
                      {formatNPR(ord.total_npr)}
                    </span>
                  </div>

                  {/* Live Studio Status Banner */}
                  <div className={`p-3 rounded border text-xs font-semibold leading-snug ${bannerClass}`}>
                    {ord.status_message}
                  </div>

                  {/* 4-Step Visual Progress Stepper */}
                  <ol
                    className="grid grid-cols-4 gap-1.5"
                    aria-label={`Progress for order ${ord.order_number}`}
                  >
                    {TRACK_STEPS.map((st, idx) => {
                      const done = stepIndex >= idx;
                      const current = stepIndex === idx;
                      return (
                        <li key={st.id} className="space-y-1.5">
                          <div
                            className={`h-1.5 rounded-full transition-colors ${
                              done
                                ? isProcessing && current
                                  ? 'bg-[#1F4BFF]'
                                  : isCompleted || isDelivered || idx < stepIndex
                                  ? 'bg-[#0D7A4F] dark:bg-[#10B981]'
                                  : 'bg-black dark:bg-[#F5F6F3]'
                                : 'bg-[#EAECE8] dark:bg-[#282C36]'
                            }`}
                          />
                          <div className="flex items-start gap-1">
                            <span
                              className={`w-3.5 h-3.5 rounded-full inline-flex items-center justify-center shrink-0 mt-0.5 ${
                                done
                                  ? isProcessing && current
                                    ? 'bg-[#1F4BFF] text-white'
                                    : 'bg-[#0D7A4F] dark:bg-[#10B981] text-white dark:text-[#0A0B0E]'
                                  : 'bg-[#EAECE8] dark:bg-[#282C36] text-[#8E95A3]'
                              }`}
                              aria-hidden="true"
                            >
                              {done && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                            </span>
                            <span
                              className={`text-[11px] leading-tight ${
                                current
                                  ? 'font-bold text-black dark:text-[#F5F6F3]'
                                  : done
                                  ? 'font-semibold text-[#4B4F56] dark:text-[#C5CAD4]'
                                  : 'text-[#8E95A3] dark:text-[#6B7280]'
                              }`}
                            >
                              {st.label}
                            </span>
                          </div>
                        </li>
                      );
                    })}
                  </ol>

                  {/* Items Summary */}
                  {Array.isArray(ord.items) && ord.items.length > 0 && (
                    <div className="pt-3 border-t border-[#EAECE8] dark:border-[#262A34] space-y-1.5">
                      {ord.items.map((item, idx) => (
                        <div
                          key={`${ord.order_number}-${idx}`}
                          className="flex items-start justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="font-semibold text-black dark:text-[#F5F6F3] truncate">
                              {item.quantity}x {item.garmentName} ({item.colorName}, Size {item.size})
                            </p>
                            {item.placementName && (
                              <p className="text-[11px] text-[#4B4F56] dark:text-[#A0A6B2] truncate">
                                {item.placementName}
                                {item.designName ? ` — ${item.designName}` : ''}
                              </p>
                            )}
                          </div>
                          <span className="font-semibold text-black dark:text-[#F5F6F3] tnum shrink-0">
                            {formatNPR((item.unitPrice || 0) * (item.quantity || 1))}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </article>
              );
            })
          )}
        </div>
      </aside>
    </div>
  );
}
