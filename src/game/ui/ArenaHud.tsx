import { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ChevronDown,
  ChevronUp,
  Gamepad2,
  Pause,
  Play,
  RotateCcw,
  Settings,
  Sun,
} from 'lucide-react';
import { CAMERA_PRESET_LIST } from '../camera/CameraController';
import type { CameraPresetId, LightingPreset } from '../config/SettingsConfig';
import type { TouchInputState } from '../player/PlayerController';
import type { SwimState } from '../player/SwimmingPhysics';
import type { BallHudStatus, MatchHudStatus } from '../scene/ArenaScene';
import { MATCH_STATE_LABELS, TEAM_DISPLAY_NAMES } from '../match/MatchFlow';
import { BrandLogo } from './BrandLogo';

interface ArenaHudProps {
  activePreset: CameraPresetId;
  lightingPreset: LightingPreset;
  swimState: SwimState;
  ballStatus: BallHudStatus;
  matchStatus: MatchHudStatus;
  onSelectPreset: (id: CameraPresetId) => void;
  onCycleLighting: () => void;
  onResetCamera: () => void;
  onOpenSettings: () => void;
  onReturnToMenu: () => void;
  onTouchInput: (input: TouchInputState) => void;
  onPickupBall: () => void;
  onStartChargeShot: () => void;
  onReleaseChargeShot: () => void;
  onCancelChargeShot: () => void;
  onPassBall: () => void;
  onDropBall: () => void;
  onStealBall: () => void;
  onTogglePause: () => void;
}

const LIGHTING_LABELS: Record<LightingPreset, string> = {
  match: 'Match',
  daylight: 'Daylight',
  night: 'Night',
};

const SWIM_STATE_LABELS: Record<SwimState, string> = {
  idle: 'Idle',
  treading: 'Treading',
  swimming: 'Swimming',
  turning: 'Turning',
};

function formatClock(seconds: number): string {
  const clamped = Math.max(0, Math.ceil(seconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function ArenaHud({
  activePreset,
  lightingPreset,
  swimState,
  ballStatus,
  matchStatus,
  onSelectPreset,
  onCycleLighting,
  onResetCamera,
  onOpenSettings,
  onReturnToMenu,
  onTouchInput,
  onPickupBall,
  onStartChargeShot,
  onReleaseChargeShot,
  onCancelChargeShot,
  onPassBall,
  onDropBall,
  onStealBall,
  onTogglePause,
}: ArenaHudProps) {
  const [dockExpanded, setDockExpanded] = useState(true);
  const [touchVisible, setTouchVisible] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(pointer: coarse)').matches : false,
  );
  const [touchState, setTouchState] = useState<TouchInputState>({ forward: 0, turn: 0, tread: false });

  const updateTouch = (patch: Partial<TouchInputState>) => {
    setTouchState((prev) => {
      const next = { ...prev, ...patch };
      onTouchInput(next);
      return next;
    });
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) {
        return;
      }
      if (event.key === 'h' || event.key === 'H') {
        setDockExpanded((prev) => !prev);
      } else if (event.key === 'c' || event.key === 'C') {
        onResetCamera();
      } else if (event.key === 'p' || event.key === 'P') {
        onTogglePause();
      } else if (event.key === 'Escape') {
        onReturnToMenu();
      } else {
        const index = Number(event.key) - 1;
        if (index >= 0 && index < CAMERA_PRESET_LIST.length) {
          onSelectPreset(CAMERA_PRESET_LIST[index].id);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onResetCamera, onReturnToMenu, onSelectPreset, onTogglePause]);

  const touchBtnBase =
    'flex items-center justify-center rounded-lg bg-[#08131f]/88 border border-slate-500/35 text-slate-100 active:bg-[#0ea5e9] active:text-[#04101a] select-none touch-none transition-colors cursor-pointer';

  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-2.5 sm:p-5">
      {/* Top bar: compact Menu left, broadcast match strip center, quiet swim/ball state right */}
      <div className="flex flex-col items-center gap-1.5 sm:gap-2">
        <div className="w-full flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 sm:gap-3">
          <div className="flex items-center gap-2 sm:gap-3 px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-lg bg-[#08131f]/90 border border-slate-500/30 pointer-events-auto shrink-0">
            <BrandLogo compact />
            <span className="h-5 w-px bg-slate-600/50 hidden sm:inline-block" aria-hidden="true" />
            <button
              type="button"
              onClick={onReturnToMenu}
              className="flex items-center gap-1.5 text-xs font-semibold text-slate-200 hover:text-sky-300 transition-colors cursor-pointer whitespace-nowrap shrink-0 min-h-[32px]"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Menu</span>
            </button>
          </div>

          {/* Professional Broadcast Scoreboard: Team A Score | Q# Timer & Status | Team B Score */}
          <div className="flex flex-col items-center gap-1 pointer-events-none">
            <div
              className="flex items-stretch rounded-lg bg-[#08131f]/95 border border-slate-500/40 overflow-hidden shadow-lg"
              aria-label="Match scoreboard"
            >
              {/* Home Team */}
              <div
                className={`flex items-center gap-2 px-2.5 sm:px-3.5 py-1.5 border-b-2 transition-colors ${
                  matchStatus.possession === 'home'
                    ? 'border-sky-400 bg-sky-500/20 text-white'
                    : 'border-transparent text-slate-200'
                }`}
              >
                <span className="w-2.5 h-2.5 rounded-sm bg-sky-500 shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline text-xs font-bold tracking-wide">{TEAM_DISPLAY_NAMES.home}</span>
                <span className="sm:hidden text-xs font-bold tracking-wide">HOME</span>
                <span
                  className="ml-1 text-lg sm:text-xl font-extrabold leading-none tabular-nums text-white"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  {matchStatus.scoreHome}
                </span>
              </div>

              {/* Quarter & Live Match Clock */}
              <div className="flex flex-col items-center justify-center px-3 sm:px-4 py-1 bg-slate-900 border-x border-slate-700/80 min-w-[78px]">
                <span className="text-[10px] font-bold tracking-[0.16em] text-sky-300 leading-none">
                  Q{matchStatus.period}
                </span>
                <span
                  className="text-sm sm:text-base font-extrabold tracking-wider text-white tabular-nums leading-tight"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  {formatClock(matchStatus.clockSeconds)}
                </span>
              </div>

              {/* Away Team */}
              <div
                className={`flex items-center gap-2 px-2.5 sm:px-3.5 py-1.5 border-b-2 transition-colors ${
                  matchStatus.possession === 'away'
                    ? 'border-rose-400 bg-rose-500/20 text-white'
                    : 'border-transparent text-slate-200'
                }`}
              >
                <span
                  className="mr-1 text-lg sm:text-xl font-extrabold leading-none tabular-nums text-white"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  {matchStatus.scoreAway}
                </span>
                <span className="hidden sm:inline text-xs font-bold tracking-wide">{TEAM_DISPLAY_NAMES.away}</span>
                <span className="sm:hidden text-xs font-bold tracking-wide">AWAY</span>
                <span className="w-2.5 h-2.5 rounded-sm bg-rose-500 shrink-0" aria-hidden="true" />
              </div>
            </div>

            <div className="hidden sm:flex items-center px-2.5 py-0.5 rounded bg-[#08131f]/88 border border-slate-600/35 text-[10px] font-bold tracking-[0.14em] text-amber-300 whitespace-nowrap">
              {MATCH_STATE_LABELS[matchStatus.state]}
            </div>
          </div>

          <div className="flex items-center gap-2.5 px-3 py-1.5 rounded-lg bg-[#08131f]/86 border border-slate-600/25 text-xs text-slate-300 pointer-events-none">
            <span className="text-slate-400 hidden sm:inline">7v7 · 3-3</span>
            <span className="hidden sm:inline" aria-hidden="true">·</span>
            <span className="font-semibold text-sky-300">{SWIM_STATE_LABELS[swimState]}</span>
            <span aria-hidden="true">·</span>
            <span
              className={
                ballStatus.mode === 'holding'
                  ? 'font-semibold text-amber-300'
                  : ballStatus.possession === 'home'
                    ? 'font-semibold text-sky-300'
                    : ballStatus.possession === 'away'
                      ? 'font-semibold text-rose-300'
                      : ballStatus.canPickup
                        ? 'font-semibold text-emerald-300'
                        : 'text-slate-300'
              }
            >
              {ballStatus.mode === 'charging'
                ? `Charging ${Math.round(ballStatus.shotCharge * 100)}%`
                : ballStatus.stealFeedback
                  ? ballStatus.stealFeedback
                  : ballStatus.mode === 'holding'
                    ? 'Holding Ball'
                    : ballStatus.mode === 'pickup'
                      ? 'Picking Up'
                      : ballStatus.mode === 'shooting'
                        ? 'Shooting'
                        : ballStatus.mode === 'passing'
                          ? 'Passing'
                          : ballStatus.canSteal
                            ? 'Press F · Steal'
                            : ballStatus.carrierLabel
                              ? `${ballStatus.carrierLabel} Ball`
                              : ballStatus.canPickup
                                ? 'Ball Ready · E'
                                : 'Ball Loose'}
            </span>
          </div>
        </div>

        {/* Prominent GOAL! Announcement Banner (upper-center, clear of lower pool) */}
        {matchStatus.goalBannerActive && matchStatus.lastScoringTeam && (
          <div
            className={`px-6 py-3 rounded-xl border-2 text-center shadow-2xl pointer-events-none ${
              matchStatus.lastScoringTeam === 'home'
                ? 'bg-[#06182c]/95 border-sky-400'
                : 'bg-[#2a0b12]/95 border-rose-400'
            }`}
            role="status"
            aria-live="assertive"
          >
            <div
              className="text-3xl sm:text-4xl font-extrabold tracking-[0.18em] text-amber-300 leading-none"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              GOAL!
            </div>
            <div className="mt-1.5 text-xs sm:text-sm font-bold tracking-wider text-white">
              {TEAM_DISPLAY_NAMES[matchStatus.lastScoringTeam]}
              {matchStatus.lastScorerLabel ? ` · ${matchStatus.lastScorerLabel}` : ''}
            </div>
            <div className="mt-0.5 text-xs font-semibold tracking-widest text-slate-300 tabular-nums">
              {matchStatus.scoreHome} — {matchStatus.scoreAway}
            </div>
          </div>
        )}

        {/* Non-blocking Referee Foul Call Banner (upper edge, match continues normally) */}
        {!matchStatus.goalBannerActive && matchStatus.foulCallActive && (
          <div
            className="px-4 py-1.5 rounded-lg bg-[#2a1707]/94 border border-amber-400/70 text-center shadow-lg pointer-events-none"
            role="status"
            aria-live="polite"
          >
            <span
              className="text-sm sm:text-base font-extrabold tracking-[0.14em] text-amber-300"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              FOUL{matchStatus.foulReason ? ` · ${matchStatus.foulReason.toUpperCase()}` : ''}
            </span>
          </div>
        )}

        {/* Compact Kickoff Countdown Banner (upper edge, never blocks pool center) */}
        {!matchStatus.goalBannerActive && !matchStatus.foulCallActive && matchStatus.countdown !== null && (
          <div className="px-4 py-1.5 rounded-lg bg-[#08131f]/92 border border-amber-400/50 text-center pointer-events-none">
            <span
              className="text-lg font-extrabold tracking-[0.14em] text-amber-300 tabular-nums"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {matchStatus.countdown === 0 ? 'KICKOFF!' : `SET · ${matchStatus.countdown}`}
            </span>
          </div>
        )}
      </div>

      {/* Bottom section: charged-shot power meter, optional touch pad, and collapsible dock */}
      <div className="relative flex flex-col items-center pointer-events-none">
        {ballStatus.mode === 'charging' && (() => {
          const pct = Math.round(Math.min(1, Math.max(0, ballStatus.shotCharge)) * 100);
          const barColor =
            pct >= 100
              ? 'bg-rose-500'
              : pct >= 75
                ? 'bg-orange-400'
                : pct >= 50
                  ? 'bg-amber-400'
                  : pct >= 25
                    ? 'bg-emerald-400'
                    : 'bg-sky-400';
          const tierLabel =
            pct >= 100
              ? 'MAX'
              : pct >= 75
                ? 'HIGH'
                : pct >= 50
                  ? 'MEDIUM'
                  : pct >= 25
                    ? 'LOW'
                    : 'MIN';

          return (
            <div
              className="mb-3 w-[min(340px,84vw)] px-4 py-2.5 rounded-xl bg-[#08131f]/92 border border-slate-500/40 shadow-xl pointer-events-none"
              role="meter"
              aria-label="Shot power"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={pct}
            >
              <div className="flex items-center justify-between text-[11px] font-bold tracking-wider mb-1.5">
                <span className="text-slate-200">SHOT POWER</span>
                <span className="flex items-center gap-2">
                  <span className="text-slate-400">{tierLabel}</span>
                  <span className="text-white tabular-nums">{pct}%</span>
                </span>
              </div>
              <div className="relative h-3 rounded-full bg-slate-900 border border-slate-600/50 overflow-hidden">
                <div
                  className={`h-full ${barColor} rounded-full`}
                  style={{ width: `${pct}%` }}
                />
                {/* Crisp static 25% / 50% / 75% power tier markers */}
                <span className="absolute inset-y-0 left-1/4 w-px bg-slate-950/75" aria-hidden="true" />
                <span className="absolute inset-y-0 left-1/2 w-px bg-slate-950/75" aria-hidden="true" />
                <span className="absolute inset-y-0 left-3/4 w-px bg-slate-950/75" aria-hidden="true" />
              </div>
            </div>
          );
        })()}
        {touchVisible && (
          <div className="w-full flex items-end justify-between mb-3 px-1 pointer-events-none">
            {/* Turn & Forward/Back touch cluster */}
            <div className="grid grid-cols-3 gap-1.5 pointer-events-auto">
              <div />
              <button
                type="button"
                className={`${touchBtnBase} w-12 h-12`}
                aria-label="Swim forward"
                onPointerDown={() => updateTouch({ forward: 1, tread: false })}
                onPointerUp={() => updateTouch({ forward: 0 })}
                onPointerLeave={() => updateTouch({ forward: 0 })}
                onPointerCancel={() => updateTouch({ forward: 0 })}
              >
                <ArrowUp className="w-5 h-5" />
              </button>
              <div />
              <button
                type="button"
                className={`${touchBtnBase} w-12 h-12`}
                aria-label="Turn left"
                onPointerDown={() => updateTouch({ turn: 1, tread: false })}
                onPointerUp={() => updateTouch({ turn: 0 })}
                onPointerLeave={() => updateTouch({ turn: 0 })}
                onPointerCancel={() => updateTouch({ turn: 0 })}
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <button
                type="button"
                className={`${touchBtnBase} w-12 h-12`}
                aria-label="Swim backward"
                onPointerDown={() => updateTouch({ forward: -1, tread: false })}
                onPointerUp={() => updateTouch({ forward: 0 })}
                onPointerLeave={() => updateTouch({ forward: 0 })}
                onPointerCancel={() => updateTouch({ forward: 0 })}
              >
                <ArrowDown className="w-5 h-5" />
              </button>
              <button
                type="button"
                className={`${touchBtnBase} w-12 h-12`}
                aria-label="Turn right"
                onPointerDown={() => updateTouch({ turn: -1, tread: false })}
                onPointerUp={() => updateTouch({ turn: 0 })}
                onPointerLeave={() => updateTouch({ turn: 0 })}
                onPointerCancel={() => updateTouch({ turn: 0 })}
              >
                <ArrowRight className="w-5 h-5" />
              </button>
            </div>

            {/* Ball & Treading water action buttons */}
            <div className="flex flex-col items-end gap-2 pointer-events-auto">
              {ballStatus.mode === 'holding' || ballStatus.mode === 'charging' ? (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    className={`${touchBtnBase} px-4 h-11 text-xs font-bold tracking-wider ${
                      ballStatus.mode === 'charging'
                        ? 'bg-amber-500 border-amber-300 text-[#04101a]'
                        : 'border-amber-400/50 text-amber-200'
                    }`}
                    onPointerDown={(e) => {
                      e.preventDefault();
                      try {
                        e.currentTarget.setPointerCapture(e.pointerId);
                      } catch {
                        // Ignore capture errors
                      }
                      onStartChargeShot();
                    }}
                    onPointerUp={(e) => {
                      e.preventDefault();
                      onReleaseChargeShot();
                    }}
                    onPointerCancel={onCancelChargeShot}
                  >
                    {ballStatus.mode === 'charging'
                      ? `${Math.round(ballStatus.shotCharge * 100)}%`
                      : 'HOLD SHOOT'}
                  </button>
                  <button
                    type="button"
                    className={`${touchBtnBase} px-4 h-11 text-xs font-bold tracking-wider border-sky-400/50 text-sky-200`}
                    onClick={onPassBall}
                  >
                    PASS
                  </button>
                  <button
                    type="button"
                    className={`${touchBtnBase} px-3.5 h-11 text-xs font-bold tracking-wider text-slate-300`}
                    onClick={onDropBall}
                  >
                    DROP
                  </button>
                </div>
              ) : ballStatus.possession === 'away' ? (
                (() => {
                  const isStealActive =
                    ballStatus.stealState === 'STEAL_APPROACH' ||
                    ballStatus.stealState === 'STEAL_JUMP' ||
                    ballStatus.stealState === 'STEAL_ARM_EXTENSION' ||
                    ballStatus.stealState === 'STEAL_CONTACT';
                  return (
                    <button
                      type="button"
                      disabled={!ballStatus.canSteal && !isStealActive}
                      className={`${touchBtnBase} px-4 h-11 text-xs font-bold tracking-wider ${
                        isStealActive
                          ? 'bg-amber-500 border-amber-300 text-[#04101a]'
                          : ballStatus.canSteal
                            ? 'border-amber-400/70 text-amber-200'
                            : 'border-slate-500/40 text-slate-400 opacity-50 cursor-not-allowed'
                      }`}
                      onClick={onStealBall}
                    >
                      {isStealActive ? 'STEALING' : 'STEAL'}
                    </button>
                  );
                })()
              ) : (
                <button
                  type="button"
                  disabled={!ballStatus.canPickup || ballStatus.mode !== 'loose'}
                  className={`${touchBtnBase} px-4 h-11 text-xs font-bold tracking-wider ${
                    ballStatus.canPickup && ballStatus.mode === 'loose'
                      ? 'border-emerald-400/60 text-emerald-200'
                      : 'opacity-40 cursor-not-allowed'
                  }`}
                  onClick={onPickupBall}
                >
                  PICKUP
                </button>
              )}

              <button
                type="button"
                className={`${touchBtnBase} px-5 h-12 text-xs font-bold tracking-wider ${
                  touchState.tread ? 'bg-[#0ea5e9] text-[#04101a]' : ''
                }`}
                onPointerDown={() => updateTouch({ tread: true, forward: 0, turn: 0 })}
                onPointerUp={() => updateTouch({ tread: false })}
                onPointerLeave={() => updateTouch({ tread: false })}
                onPointerCancel={() => updateTouch({ tread: false })}
              >
                TREAD
              </button>
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={() => setDockExpanded((prev) => !prev)}
          className="pointer-events-auto flex items-center gap-1.5 px-3.5 py-1.5 rounded-t-lg bg-[#08131f]/92 border border-b-0 border-slate-500/30 text-[11px] font-medium tracking-wide text-slate-300 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
          aria-expanded={dockExpanded}
        >
          {dockExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
          <span>{dockExpanded ? 'Hide Controls' : 'Show Controls'}</span>
        </button>

        {dockExpanded && (
          <div
            className="pointer-events-auto flex flex-wrap items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-[#08131f]/92 border border-slate-500/30 shadow-2xl max-w-[min(980px,96vw)]"
            role="toolbar"
            aria-label="Arena Camera and Environment Controls"
          >
            {/* Camera view preset buttons (includes Player Follow + Phase 1 Arena cameras) */}
            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-900/90 border border-slate-700/60 overflow-x-auto max-w-full">
              {CAMERA_PRESET_LIST.map((preset) => {
                const isActive = preset.id === activePreset;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onSelectPreset(preset.id)}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 min-h-[34px] ${
                      isActive
                        ? 'bg-[#0ea5e9] text-[#04101a]'
                        : 'text-slate-300 hover:text-white hover:bg-slate-800'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            <span className="h-6 w-px bg-slate-600/40 hidden sm:inline-block" aria-hidden="true" />

            {/* Touch Pad Toggle (auto-shown on touch devices, toggleable on desktop) */}
            <button
              type="button"
              onClick={() => setTouchVisible((prev) => !prev)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 min-h-[34px] ${
                touchVisible
                  ? 'bg-[#0ea5e9]/20 border-sky-400/50 text-sky-200'
                  : 'bg-slate-800/90 hover:bg-slate-700 border-slate-600/40 text-slate-100'
              }`}
              title="Toggle on-screen touch controls"
            >
              <Gamepad2 className="w-3.5 h-3.5" />
              <span>Touch</span>
            </button>

            {/* Quick Lighting Preset Switch */}
            <button
              type="button"
              onClick={onCycleLighting}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800/90 hover:bg-slate-700 border border-slate-600/40 text-xs font-medium text-slate-100 transition-colors cursor-pointer whitespace-nowrap shrink-0 min-h-[34px]"
              title="Cycle arena lighting preset"
            >
              <Sun className="w-3.5 h-3.5 text-amber-300" />
              <span>{LIGHTING_LABELS[lightingPreset]}</span>
            </button>

            {/* Reset Camera */}
            <button
              type="button"
              onClick={onResetCamera}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800/90 hover:bg-slate-700 border border-slate-600/40 text-xs font-medium text-slate-100 transition-colors cursor-pointer whitespace-nowrap shrink-0 min-h-[34px]"
              title="Reset camera (C)"
            >
              <RotateCcw className="w-3.5 h-3.5 text-sky-300" />
              <span>Reset</span>
            </button>

            {/* Pause / Resume Match */}
            <button
              type="button"
              onClick={onTogglePause}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 min-h-[34px] ${
                matchStatus.isPaused
                  ? 'bg-amber-500/20 border-amber-400/60 text-amber-200'
                  : 'bg-slate-800/90 hover:bg-slate-700 border-slate-600/40 text-slate-100'
              }`}
              title="Pause / Resume match (P)"
            >
              {matchStatus.isPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
              <span>{matchStatus.isPaused ? 'Resume' : 'Pause'}</span>
            </button>

            {/* Settings */}
            <button
              type="button"
              onClick={onOpenSettings}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800/90 hover:bg-slate-700 border border-slate-600/40 text-xs font-medium text-slate-100 transition-colors cursor-pointer whitespace-nowrap shrink-0 min-h-[34px]"
              title="Open settings"
            >
              <Settings className="w-3.5 h-3.5 text-slate-200" />
              <span>Settings</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
