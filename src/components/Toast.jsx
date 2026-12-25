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
      } w-[calc(100%-2rem)] max-w-md bg-black dark:bg-[#191C23] text-white px-4 py-3 rounded-full shadow-xl border border-white/15 dark:border-[#323746] flex items-center gap-3 text-sm`}
    >
      <span className="leading-snug flex-1">{toast.message}</span>
      {toast.action && (
        <button
          type="button"
          onClick={() => {
            toast.action.onClick();
            dismissToast();
          }}
          className="text-xs font-semibold text-[#93B4FF] hover:text-white underline shrink-0 cursor-pointer"
        >
          {toast.action.label}
        </button>
      )}
      <button
        type="button"
        onClick={dismissToast}
        aria-label="Dismiss notification"
        className="text-white/60 hover:text-white cursor-pointer shrink-0"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}
