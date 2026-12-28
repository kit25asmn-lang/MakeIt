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
  { id: 'pending', label: 'Received', Icon: Package },
  { id: 'processing', label: 'Stitching', Icon: Sparkles },
  { id: 'completed', label: 'Completed', Icon: CheckCircle2 },
  { id: 'delivered', label: 'Delivered', Icon: Truck },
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
        <aside className="dialog-sheet-right w-full max-w-lg bg-[#121215]/94 backdrop-blur-2xl text-[#FAFAFA] h-[100dvh] flex flex-col border-l border-white/[0.08]">
          <div className="px-5 sm:px-6 h-16 border-b border-white/[0.08] flex items-center justify-between gap-3 shrink-0">
            <div>
              <h1
                id="order-tracker-heading"
                className="text-base font-semibold tracking-[-0.02em] text-[#FAFAFA]"
              >
                Track Stitch Order
              </h1>
              <p className="text-[11px] text-[#71717A]">
                Live Kathmandu embroidery floor updates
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
                className="w-9 h-9 rounded-full inline-flex items-center justify-center border border-white/[0.08] text-[#A1A1AA] hover:text-[#FAFAFA] hover:border-white/25 transition-colors cursor-pointer disabled:opacity-50"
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
                className="w-9 h-9 rounded-full inline-flex items-center justify-center border border-white/[0.08] text-[#A1A1AA] hover:text-[#FAFAFA] hover:border-white/25 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="p-5 sm:p-6 border-b border-white/[0.08] shrink-0">
            <form onSubmit={handleLookup} noValidate className="flex gap-2">
              <div className="relative flex-1">
                <Search
                  className="w-4 h-4 text-[#71717A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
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
                  className="w-full h-10 pl-9 pr-3 rounded-xl border border-white/[0.08] bg-[#18181B] text-xs text-[#FAFAFA] placeholder:text-[#71717A] focus:border-white/30 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={trackingLoading}
                className="studio-cta h-10 px-4 rounded-xl text-xs font-semibold disabled:opacity-60 cursor-pointer shrink-0 inline-flex items-center gap-1.5"
              >
                {trackingLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />}
                <span>Check</span>
              </button>
            </form>
            {lookupError && (
              <p role="alert" className="mt-2 text-xs text-red-400">
                {lookupError}
              </p>
            )}
          </div>

          <div className="flex-1 overflow-y-auto studio-scroll px-5 sm:px-6 py-6 space-y-4">
            {trackingLoading && trackedOrders.length === 0 ? (
              <div className="py-12 text-center text-xs text-[#71717A] inline-flex items-center justify-center gap-2 w-full">
                <Loader2 className="w-4 h-4 animate-spin text-[#FAFAFA]" aria-hidden="true" />
                <span>Checking studio production board...</span>
              </div>
            ) : trackedOrders.length === 0 ? (
              <div className="py-12 text-center space-y-2">
                <p className="text-base font-semibold text-[#FAFAFA]">
                  {hasSearchedManually ? 'No matching order found' : 'No orders linked yet'}
                </p>
                <p className="text-xs text-[#71717A] max-w-[34ch] mx-auto">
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

                return (
                  <article
                    key={ord.order_number}
                    className="rounded-2xl bg-[#18181B] border border-white/[0.08] p-4 sm:p-5 space-y-4"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <h2 className="font-mono text-sm font-bold text-[#FAFAFA] tnum">
                            {ord.order_number}
                          </h2>
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold border ${
                              isCompleted
                                ? 'bg-emerald-950/50 border-emerald-500/30 text-emerald-300'
                                : isProcessing
                                ? 'bg-white text-[#09090B] border-white'
                                : 'bg-[#121215] border-white/[0.1] text-[#A1A1AA]'
                            }`}
                          >
                            {ord.status_label}
                          </span>
                        </div>
                        <p className="mt-1 font-mono text-[11px] text-[#71717A] tnum">
                          Delivery: {ord.delivery_window}
                          {ord.updated_at ? ` · ${formatRelativeTimestamp(ord.updated_at)}` : ''}
                        </p>
                      </div>
                      <span className="font-mono text-sm font-bold text-[#FAFAFA] tnum shrink-0">
                        {formatNPR(ord.total_npr)}
                      </span>
                    </div>

                    <div className="p-3 rounded-xl bg-[#121215] border border-white/[0.06] text-xs text-[#A1A1AA] leading-snug">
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
                              className={`h-0.5 rounded-full transition-colors ${
                                done ? 'bg-white' : 'bg-white/[0.1]'
                              }`}
                            />
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span
                                className={`w-3.5 h-3.5 rounded-full inline-flex items-center justify-center shrink-0 ${
                                  done ? 'bg-white text-[#09090B]' : 'bg-white/[0.08] text-[#71717A]'
                                }`}
                                aria-hidden="true"
                              >
                                {done && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                              </span>
                              <span
                                className={`text-[11px] truncate ${
                                  current ? 'font-semibold text-[#FAFAFA]' : done ? 'text-[#A1A1AA]' : 'text-[#71717A]'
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
                      <div className="pt-3 border-t border-white/[0.06] space-y-1.5">
                        {ord.items.map((item, idx) => (
                          <div
                            key={`${ord.order_number}-${idx}`}
                            className="flex items-start justify-between gap-2 text-xs"
                          >
                            <div className="min-w-0">
                              <p className="font-medium text-[#FAFAFA] truncate">
                                {item.quantity}x {item.garmentName} ({item.colorName}, {item.size})
                              </p>
                              {item.placementName && (
                                <p className="text-[11px] text-[#71717A] truncate">
                                  {item.placementName}
                                  {item.designName ? `: ${item.designName}` : ''}
                                </p>
                              )}
                            </div>
                            <span className="font-mono font-medium text-[#FAFAFA] tnum shrink-0">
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
