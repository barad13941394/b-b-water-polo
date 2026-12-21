import { Play, Settings, LogOut } from 'lucide-react';
import { BrandLogo } from './BrandLogo';

interface MainMenuProps {
  onPlay: () => void;
  onOpenSettings: () => void;
  onExit: () => void;
}

export function MainMenu({ onPlay, onOpenSettings, onExit }: MainMenuProps) {
  return (
    <div
      className="bb-modal-scroll fixed inset-0 z-20 flex flex-col justify-between gap-4 overflow-y-auto pointer-events-none"
      style={{
        paddingTop: 'max(1.25rem, var(--safe-top))',
        paddingRight: 'max(1.25rem, var(--safe-right))',
        paddingBottom: 'max(1.25rem, var(--safe-bottom))',
        paddingLeft: 'max(1.25rem, var(--safe-left))',
        background:
          'linear-gradient(90deg, rgba(6,15,25,0.88) 0%, rgba(6,15,25,0.58) 38%, rgba(6,15,25,0.08) 70%, rgba(6,15,25,0) 100%)',
      }}
    >
      {/* Top quiet brand header */}
      <div className="flex items-center justify-between pointer-events-auto shrink-0">
        <span className="text-xs font-medium tracking-[0.18em] text-slate-300/90 uppercase">
          Championship Aquatics Arena
        </span>
      </div>

      {/* Primary left-anchored sports menu stack */}
      <div className="flex flex-col items-start max-w-lg pointer-events-auto my-auto">
        <BrandLogo />
        <p className="mt-3 sm:mt-4 max-w-sm text-xs sm:text-base leading-relaxed text-slate-300">
          Indoor 25m × 20m competition venue with animated water physics, official goals, and 7v7 tactical water polo action.
        </p>

        <nav className="mt-5 sm:mt-8 flex flex-col gap-2.5 sm:gap-3 w-full max-w-[260px]" aria-label="Main Menu">
          <button
            type="button"
            onClick={onPlay}
            className="group flex items-center justify-between px-6 py-3 sm:py-3.5 min-h-[44px] rounded-lg bg-[#0ea5e9] hover:bg-[#38bdf8] text-[#05121d] font-bold tracking-[0.1em] text-base transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-300 shadow-lg cursor-pointer whitespace-nowrap"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            <span>PLAY</span>
            <Play className="w-4 h-4 fill-current transition-transform duration-150 group-hover:translate-x-0.5" />
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            className="flex items-center justify-between px-6 py-3 min-h-[44px] rounded-lg bg-[#0b1a29]/90 hover:bg-[#13293f] border border-slate-500/35 text-slate-100 font-semibold tracking-[0.09em] text-base transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-300 cursor-pointer whitespace-nowrap"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            <span>SETTINGS</span>
            <Settings className="w-4 h-4 text-sky-300" />
          </button>

          <button
            type="button"
            onClick={onExit}
            className="flex items-center justify-between px-6 py-3 min-h-[44px] rounded-lg bg-[#0b1a29]/70 hover:bg-[#2a1520] border border-slate-600/35 hover:border-rose-400/50 text-slate-300 hover:text-rose-200 font-semibold tracking-[0.09em] text-base transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-300 cursor-pointer whitespace-nowrap"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            <span>EXIT</span>
            <LogOut className="w-4 h-4" />
          </button>
        </nav>
      </div>

      {/* Bottom subtle key line */}
      <div className="flex items-center gap-3 text-xs text-slate-400">
        <span>25m × 20m Indoor Basin</span>
        <span aria-hidden="true">·</span>
        <span>World Aquatics Standard</span>
      </div>
    </div>
  );
}
