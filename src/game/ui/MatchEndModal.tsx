import { RotateCcw, Home, Trophy } from 'lucide-react';
import { TEAM_DISPLAY_NAMES } from '../match/MatchFlow';
import type { MatchHudStatus } from '../scene/ArenaScene';

interface MatchEndModalProps {
  matchStatus: MatchHudStatus;
  onRestartMatch: () => void;
  onReturnToMenu: () => void;
}

export function MatchEndModal({
  matchStatus,
  onRestartMatch,
  onReturnToMenu,
}: MatchEndModalProps) {
  const { scoreHome, scoreAway } = matchStatus;
  const winner: 'home' | 'away' | 'draw' =
    scoreHome > scoreAway ? 'home' : scoreAway > scoreHome ? 'away' : 'draw';

  const titleText =
    winner === 'home'
      ? `${TEAM_DISPLAY_NAMES.home} WINS`
      : winner === 'away'
        ? `${TEAM_DISPLAY_NAMES.away} WINS`
        : 'MATCH DRAW';

  const accentBorder =
    winner === 'home'
      ? 'border-sky-400/60'
      : winner === 'away'
        ? 'border-rose-400/60'
        : 'border-amber-400/60';

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center bg-[#040a11]/78"
      style={{
        paddingTop: 'max(0.75rem, var(--safe-top))',
        paddingRight: 'max(0.75rem, var(--safe-right))',
        paddingBottom: 'max(0.75rem, var(--safe-bottom))',
        paddingLeft: 'max(0.75rem, var(--safe-left))',
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="full-time-title"
    >
      <div
        className={`bb-modal-scroll w-full max-w-md max-h-[calc(100dvh-1.5rem)] overflow-y-auto rounded-2xl bg-[#081523] border-2 ${accentBorder} shadow-2xl text-center`}
      >
        <div className="px-6 pt-6 pb-4 border-b border-slate-700/70 bg-[#06101b]">
          <div className="inline-flex items-center justify-center gap-2 text-xs font-bold tracking-[0.2em] text-amber-300 uppercase">
            <Trophy className="w-4 h-4" />
            <span>Full Time · 4 Quarters</span>
          </div>
          <h2
            id="full-time-title"
            className="mt-2 text-3xl sm:text-4xl font-extrabold tracking-[0.08em] text-white"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            {titleText}
          </h2>
        </div>

        <div className="px-6 py-6 flex items-center justify-center gap-6">
          <div className="flex flex-col items-center gap-1 min-w-[92px]">
            <span className="w-3 h-3 rounded-sm bg-sky-500" aria-hidden="true" />
            <span className="text-xs font-bold tracking-wider text-sky-300">
              {TEAM_DISPLAY_NAMES.home}
            </span>
            <span
              className="text-5xl font-extrabold text-white tabular-nums leading-none mt-1"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {scoreHome}
            </span>
          </div>

          <span
            className="text-2xl font-bold text-slate-500"
            style={{ fontFamily: 'var(--font-display)' }}
            aria-hidden="true"
          >
            —
          </span>

          <div className="flex flex-col items-center gap-1 min-w-[92px]">
            <span className="w-3 h-3 rounded-sm bg-rose-500" aria-hidden="true" />
            <span className="text-xs font-bold tracking-wider text-rose-300">
              {TEAM_DISPLAY_NAMES.away}
            </span>
            <span
              className="text-5xl font-extrabold text-white tabular-nums leading-none mt-1"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {scoreAway}
            </span>
          </div>
        </div>

        <div className="px-6 pb-6 pt-2 flex flex-col sm:flex-row gap-3">
          <button
            type="button"
            onClick={onRestartMatch}
            className="flex-1 flex items-center justify-center gap-2 px-5 py-3 rounded-lg bg-[#0ea5e9] hover:bg-[#38bdf8] text-[#04101a] font-bold text-sm tracking-wider transition-colors cursor-pointer whitespace-nowrap"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            <RotateCcw className="w-4 h-4" />
            <span>PLAY AGAIN</span>
          </button>
          <button
            type="button"
            onClick={onReturnToMenu}
            className="flex-1 flex items-center justify-center gap-2 px-5 py-3 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600/50 text-slate-100 font-bold text-sm tracking-wider transition-colors cursor-pointer whitespace-nowrap"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            <Home className="w-4 h-4 text-sky-300" />
            <span>MAIN MENU</span>
          </button>
        </div>
      </div>
    </div>
  );
}
