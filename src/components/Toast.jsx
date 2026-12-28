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
        adminOpen ? 'z-[60]' : 'z-50'
      } w-[calc(100%-2rem)] max-w-md studio-panel text-[#FAFAFA] px-4 py-3 rounded-2xl flex items-center gap-3 text-xs font-medium`}
    >
      <span className="leading-snug flex-1">{toast.message}</span>
      {toast.action && (
        <button
          type="button"
          onClick={() => {
            toast.action.onClick();
            dismissToast();
          }}
          className="text-xs font-semibold text-white underline shrink-0 cursor-pointer"
        >
          {toast.action.label}
        </button>
      )}
      <button
        type="button"
        onClick={dismissToast}
        aria-label="Dismiss notification"
        className="text-[#71717A] hover:text-[#FAFAFA] cursor-pointer shrink-0 transition-colors"
      >
        <X className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
      </button>
    </div>
  );
}
