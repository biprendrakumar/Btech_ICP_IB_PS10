import { Loader2 } from 'lucide-react';

export function LoadingState({
  variant = 'spinner',
  message = 'Loading...',
  count = 3,
}) {
  if (variant === 'skeleton') {
    return (
      <div className="space-y-3" aria-busy="true" aria-label={message}>
        {Array.from({ length: count }).map((_, index) => (
          <div
            key={index}
            className="animate-pulse rounded-2xl border border-slate-200 bg-white p-5"
          >
            <div className="mb-3 h-4 w-1/3 rounded bg-slate-200" />
            <div className="mb-2 h-3 w-full rounded bg-slate-100" />
            <div className="h-3 w-2/3 rounded bg-slate-100" />
          </div>
        ))}
      </div>
    );
  }

  return (
    <div
      className="flex flex-col items-center justify-center gap-3 py-12 text-center"
      role="status"
      aria-live="polite"
    >
      <Loader2 className="h-8 w-8 animate-spin text-[#FF5A5F]" aria-hidden="true" />
      <p className="text-sm font-medium text-slate-600">{message}</p>
    </div>
  );
}

export default LoadingState;
