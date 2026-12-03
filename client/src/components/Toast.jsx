import { useEffect } from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';

const TOAST_STYLES = {
  success: {
    container: 'border-[#22C55E]/30 bg-emerald-50 text-emerald-900',
    icon: <CheckCircle2 className="h-5 w-5 shrink-0 text-[#22C55E]" />,
  },
  error: {
    container: 'border-red-200 bg-red-50 text-red-900',
    icon: <AlertCircle className="h-5 w-5 shrink-0 text-red-600" />,
  },
  info: {
    container: 'border-indigo-200 bg-indigo-50 text-indigo-900',
    icon: <Info className="h-5 w-5 shrink-0 text-[#4F46E5]" />,
  },
};

export function Toast({
  message,
  type = 'info',
  onClose,
  duration = 4000,
}) {
  useEffect(() => {
    if (!message || !duration) return;
    const timer = setTimeout(() => {
      onClose?.();
    }, duration);
    return () => clearTimeout(timer);
  }, [message, duration, onClose]);

  if (!message) return null;

  const style = TOAST_STYLES[type] || TOAST_STYLES.info;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`fixed bottom-4 right-4 left-4 z-50 mx-auto flex max-w-sm items-start gap-3 rounded-xl border p-3.5 shadow-lg sm:left-auto ${style.container}`}
    >
      {style.icon}
      <p className="flex-1 text-sm font-medium">{message}</p>
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          aria-label="Dismiss notification"
          className="rounded p-0.5 opacity-70 transition-opacity hover:opacity-100"
        >
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}

export default Toast;
