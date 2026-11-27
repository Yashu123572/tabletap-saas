import React from 'react';
import { X } from 'lucide-react';
import { useTableTap } from '../context/TableTapContext';

export const ToastStack: React.FC = () => {
  const { toasts, dismissToast } = useTableTap();

  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="no-print fixed top-16 right-4 z-50 flex flex-col gap-2 max-w-sm w-[calc(100%-2rem)] sm:w-auto pointer-events-none"
    >
      {toasts.map((toast) => {
        const bgClass =
          toast.tone === 'error'
            ? 'bg-[#B91C1C] text-white'
            : toast.tone === 'success'
              ? 'bg-[#11382B] text-white'
              : 'bg-[#1B1F1D] text-white';

        return (
          <div
            key={toast.id}
            className={`pointer-events-auto rounded-xl px-4 py-3 shadow-lg flex items-center justify-between gap-3 text-xs font-medium ${bgClass}`}
          >
            <span>{toast.message}</span>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              aria-label="Dismiss notification"
              className="p-0.5 text-white/75 hover:text-white"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
