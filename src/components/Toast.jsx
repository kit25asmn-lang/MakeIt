import { X } from 'lucide-react';
import { useStore } from '../context/StoreContext';

export function Toast() {
  const { toast, cartOpen, adminOpen, dismissToast } = useStore();
  if (!toast || cartOpen) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`fixed bottom-5 left-1/2 -translate-x-1/2 ${
        adminOpen ? 'z-[60]' : 'z-40'
      } w-[calc(100%-2rem)] max-w-md bg-[#0B0C0E] dark:bg-[#181B22] text-[#F5F5F2] px-4 py-3 border border-white/20 dark:border-[#323746] flex items-center gap-3 text-sm`}
    >
      <span className="leading-snug flex-1">{toast.message}</span>
      {toast.action && (
        <button
          type="button"
          onClick={() => {
            toast.action.onClick();
            dismissToast();
          }}
          className="text-xs font-semibold uppercase tracking-[0.06em] text-[#93B4FF] hover:text-[#F5F5F2] underline shrink-0 cursor-pointer"
        >
          {toast.action.label}
        </button>
      )}
      <button
        type="button"
        onClick={dismissToast}
        aria-label="Dismiss notification"
        className="text-white/65 hover:text-[#F5F5F2] cursor-pointer shrink-0"
      >
        <X className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
      </button>
    </div>
  );
}
