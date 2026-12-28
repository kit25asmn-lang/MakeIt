import { useState, useEffect, useRef } from 'react';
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

  const dialogRef = useRef(null);
  const [lookupInput, setLookupInput] = useState('');
  const [lookupError, setLookupError] = useState('');
  const [hasSearchedManually, setHasSearchedManually] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (orderTrackerOpen) {
      if (!lookupInput && userEmail) {
        setLookupInput(userEmail);
      }
      refreshTrackedOrders({ silent: false });
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [orderTrackerOpen, userEmail, refreshTrackedOrders]);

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
    <dialog
      ref={dialogRef}
      aria-labelledby="order-tracker-heading"
      onClose={() => setOrderTrackerOpen(false)}
      onClick={(e) => {
        if (e.target === dialogRef.current) setOrderTrackerOpen(false);
      }}
      className="makeit-dialog justify-end"
    >
      {orderTrackerOpen && (
        <aside className="dialog-sheet-right w-full max-w-lg bg-[#FAFAFA] dark:bg-[#0B0C0E] text-[#0B0C0E] dark:text-[#F5F5F2] h-[100dvh] flex flex-col border-l border-[#DFDFDC] dark:border-[#242730]">
          {/* Header */}
          <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-[#DFDFDC] dark:border-[#242730] flex items-center justify-between gap-3 shrink-0">
            <div>
              <h1
                id="order-tracker-heading"
                className="font-display text-lg font-extrabold tracking-tight text-[#0B0C0E] dark:text-[#F5F5F2]"
              >
                Track your stitch order
              </h1>
              <p className="text-xs text-[#52565E] dark:text-[#9DA1AA]">
                Live updates from our Kathmandu embroidery floor
              </p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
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
                className="inline-flex items-center justify-center w-11 h-11 sm:w-9 sm:h-9 border border-[#DFDFDC] dark:border-[#242730] text-[#0B0C0E] dark:text-[#F5F5F2] hover:border-[#0B0C0E] dark:hover:border-[#F5F5F2] transition-colors cursor-pointer disabled:opacity-50"
              >
                <RefreshCw
                  className={`w-4 h-4 ${trackingLoading ? 'animate-spin' : ''}`}
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
              </button>
              <button
                type="button"
                autoFocus
                onClick={() => setOrderTrackerOpen(false)}
                aria-label="Close order tracker"
                className="w-11 h-11 sm:w-9 sm:h-9 inline-flex items-center justify-center border border-[#DFDFDC] dark:border-[#242730] text-[#0B0C0E] dark:text-[#F5F5F2] hover:border-[#0B0C0E] dark:hover:border-[#F5F5F2] transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Lookup Form */}
          <div className="p-6 border-b border-[#DFDFDC] dark:border-[#242730] bg-[#F2F2EF] dark:bg-[#121419] shrink-0">
            <form onSubmit={handleLookup} noValidate className="flex gap-2">
              <div className="relative flex-1">
                <Search
                  className="w-4 h-4 text-[#52565E] dark:text-[#9DA1AA] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  strokeWidth={1.75}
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
                  className="w-full pl-9 pr-3 py-2.5 border border-[#DFDFDC] dark:border-[#242730] bg-[#FAFAFA] dark:bg-[#0B0C0E] text-sm text-[#0B0C0E] dark:text-[#F5F5F2] placeholder:text-[#52565E]/70 dark:placeholder:text-[#7D8492] focus:border-[#0B0C0E] dark:focus:border-[#F5F5F2] focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={trackingLoading}
                className="btn-press px-4 py-2.5 bg-[#0B0C0E] dark:bg-[#F5F5F2] text-[#F5F5F2] dark:text-[#0B0C0E] text-xs font-semibold uppercase tracking-[0.08em] hover:bg-[#1F4BFF] dark:hover:bg-[#1F4BFF] dark:hover:text-[#F5F5F2] disabled:opacity-60 cursor-pointer shrink-0 inline-flex items-center gap-1.5"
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
          <div className="flex-1 overflow-y-auto px-6 py-6 space-y-4">
            {trackingLoading && trackedOrders.length === 0 ? (
              <div className="py-12 text-center text-sm text-[#52565E] dark:text-[#9DA1AA] inline-flex items-center justify-center gap-2 w-full">
                <Loader2 className="w-4 h-4 animate-spin text-[#1F4BFF]" aria-hidden="true" />
                <span>Checking studio production board...</span>
              </div>
            ) : trackedOrders.length === 0 ? (
              <div className="py-12 text-center space-y-2">
                <p className="font-display text-lg font-bold text-[#0B0C0E] dark:text-[#F5F5F2]">
                  {hasSearchedManually ? 'No matching order found' : 'No orders linked yet'}
                </p>
                <p className="text-xs sm:text-sm text-[#52565E] dark:text-[#9DA1AA] max-w-[34ch] mx-auto">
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
                  ? 'bg-[#1F4BFF]/10 dark:bg-[#1F4BFF]/20 border-[#1F4BFF]/40 text-[#1438CC] dark:text-[#93B4FF]'
                  : isCompleted
                  ? 'bg-[#0D7A4F]/10 dark:bg-[#10B981]/15 border-[#0D7A4F]/35 text-[#0D7A4F] dark:text-[#34D399]'
                  : isDelivered
                  ? 'bg-[#F2F2EF] dark:bg-[#181B22] border-[#DFDFDC] dark:border-[#242730] text-[#0B0C0E] dark:text-[#F5F5F2]'
                  : 'bg-[#F2F2EF] dark:bg-[#181B22] border-[#DFDFDC] dark:border-[#242730] text-[#0B0C0E] dark:text-[#F5F5F2]';

                return (
                  <article
                    key={ord.order_number}
                    className="bg-[#F2F2EF] dark:bg-[#121419] border border-[#DFDFDC] dark:border-[#242730] p-4 sm:p-5 space-y-4"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <h2 className="font-display text-base font-extrabold text-[#0B0C0E] dark:text-[#F5F5F2] tnum">
                            {ord.order_number}
                          </h2>
                          <span
                            className={`inline-flex items-center gap-1.5 px-2 py-0.5 text-[11px] font-bold uppercase tracking-[0.06em] border ${bannerClass}`}
                          >
                            {ord.status_label}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-[#52565E] dark:text-[#9DA1AA] tnum">
                          Delivery: {ord.delivery_window}
                          {ord.updated_at ? ` / Updated ${formatRelativeTimestamp(ord.updated_at)}` : ''}
                        </p>
                      </div>
                      <span className="font-display text-base font-extrabold text-[#0B0C0E] dark:text-[#F5F5F2] tnum shrink-0">
                        {formatNPR(ord.total_npr)}
                      </span>
                    </div>

                    <div className={`p-3 border text-xs font-semibold leading-snug ${bannerClass}`}>
                      {ord.status_message}
                    </div>

                    <ol
                      className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-2"
                      aria-label={`Progress for order ${ord.order_number}`}
                    >
                      {TRACK_STEPS.map((st, idx) => {
                        const done = stepIndex >= idx;
                        const current = stepIndex === idx;
                        return (
                          <li key={st.id} className="space-y-1.5 min-w-0">
                            <div
                              className={`h-1 transition-colors ${
                                done
                                  ? isProcessing && current
                                    ? 'bg-[#1F4BFF]'
                                    : isCompleted || isDelivered || idx < stepIndex
                                    ? 'bg-[#0D7A4F] dark:bg-[#10B981]'
                                    : 'bg-[#0B0C0E] dark:bg-[#F5F5F2]'
                                  : 'bg-[#DFDFDC] dark:bg-[#242730]'
                              }`}
                            />
                            <div className="flex items-start gap-1.5 min-w-0">
                              <span
                                className={`w-4 h-4 inline-flex items-center justify-center shrink-0 mt-0.5 ${
                                  done
                                    ? isProcessing && current
                                      ? 'bg-[#1F4BFF] text-[#F5F5F2]'
                                      : 'bg-[#0D7A4F] dark:bg-[#10B981] text-[#F5F5F2] dark:text-[#0B0C0E]'
                                    : 'bg-[#DFDFDC] dark:bg-[#242730] text-[#8E95A3]'
                                }`}
                                aria-hidden="true"
                              >
                                {done && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                              </span>
                              <span
                                className={`text-[11px] leading-snug break-words ${
                                  current
                                    ? 'font-bold text-[#0B0C0E] dark:text-[#F5F5F2]'
                                    : done
                                    ? 'font-semibold text-[#52565E] dark:text-[#C5CAD4]'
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

                    {Array.isArray(ord.items) && ord.items.length > 0 && (
                      <div className="pt-3 border-t border-[#DFDFDC] dark:border-[#242730] space-y-1.5">
                        {ord.items.map((item, idx) => (
                          <div
                            key={`${ord.order_number}-${idx}`}
                            className="flex items-start justify-between gap-2 text-xs"
                          >
                            <div className="min-w-0">
                              <p className="font-semibold text-[#0B0C0E] dark:text-[#F5F5F2] truncate">
                                {item.quantity}x {item.garmentName} ({item.colorName}, Size {item.size})
                              </p>
                              {item.placementName && (
                                <p className="text-[11px] text-[#52565E] dark:text-[#9DA1AA] truncate">
                                  {item.placementName}
                                  {item.designName ? `: ${item.designName}` : ''}
                                </p>
                              )}
                            </div>
                            <span className="font-semibold text-[#0B0C0E] dark:text-[#F5F5F2] tnum shrink-0">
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
      )}
    </dialog>
  );
}
