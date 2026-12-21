import { BrandLogo } from './BrandLogo';

interface ExitOverlayProps {
  onReturnToMenu: () => void;
  onPlay: () => void;
}

export function ExitOverlay({ onReturnToMenu, onPlay }: ExitOverlayProps) {
  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center bg-[#050d16]/90"
      style={{
        paddingTop: 'max(1rem, var(--safe-top))',
        paddingRight: 'max(1rem, var(--safe-right))',
        paddingBottom: 'max(1rem, var(--safe-bottom))',
        paddingLeft: 'max(1rem, var(--safe-left))',
      }}
    >
      <div className="w-full max-w-md rounded-xl bg-[#0a1826] border border-slate-600/35 p-6 sm:p-8 flex flex-col items-center text-center shadow-2xl">
        <BrandLogo compact />
        <h2
          className="mt-6 text-3xl font-bold tracking-[0.06em] text-white"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          SESSION ENDED
        </h2>
        <p className="mt-2 text-sm text-slate-300 leading-relaxed">
          Thank you for playing B&amp;B Waterpolo. You may close this tab or return to the arena.
        </p>
        <div className="mt-7 flex items-center gap-3 w-full">
          <button
            type="button"
            onClick={onReturnToMenu}
            className="flex-1 py-2.5 px-4 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600/50 text-slate-100 text-sm font-semibold transition-colors cursor-pointer"
          >
            Main Menu
          </button>
          <button
            type="button"
            onClick={onPlay}
            className="flex-1 py-2.5 px-4 rounded-lg bg-[#0ea5e9] hover:bg-[#38bdf8] text-[#05121d] text-sm font-bold transition-colors cursor-pointer"
          >
            Enter Arena
          </button>
        </div>
      </div>
    </div>
  );
}
