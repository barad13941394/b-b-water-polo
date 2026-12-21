import { BrandLogo } from './BrandLogo';

interface WebGLFallbackProps {
  message: string;
  onRetry?: () => void;
}

export function WebGLFallback({ message, onRetry }: WebGLFallbackProps) {
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center p-6 bg-[#07111b] text-slate-100">
      <div className="max-w-md w-full rounded-xl bg-[#0c1d2e] border border-slate-600/35 p-8 text-center shadow-2xl">
        <div className="flex justify-center">
          <BrandLogo compact />
        </div>
        <h1
          className="mt-6 text-2xl font-bold tracking-[0.06em] text-white"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          3D RENDERER UNAVAILABLE
        </h1>
        <p className="mt-3 text-sm text-slate-300 leading-relaxed">{message}</p>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="mt-6 px-6 py-2.5 rounded-lg bg-[#0ea5e9] hover:bg-[#38bdf8] text-[#05121d] font-bold text-sm transition-colors cursor-pointer"
          >
            Retry
          </button>
        )}
      </div>
    </div>
  );
}
