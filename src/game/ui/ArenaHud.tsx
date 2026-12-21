import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Gamepad2,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Settings,
  Sun,
} from 'lucide-react';
import { CAMERA_PRESET_LIST } from '../camera/CameraController';
import type { CameraPresetId, GameSettings, LightingPreset } from '../config/SettingsConfig';
import type { TouchInputState } from '../player/PlayerController';
import type { SwimState } from '../player/SwimmingPhysics';
import type { BallHudStatus, MatchHudStatus } from '../scene/ArenaScene';
import { MATCH_STATE_LABELS, TEAM_DISPLAY_NAMES } from '../match/MatchFlow';
import { BrandLogo } from './BrandLogo';
import { MobileTouchControls } from './MobileTouchControls';

interface ArenaHudProps {
  settings: GameSettings;
  settingsOpen: boolean;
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
  onSwitchPlayer: () => void;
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
  settings,
  settingsOpen,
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
  onSwitchPlayer,
  onTogglePause,
}: ArenaHudProps) {
  const [dockExpanded, setDockExpanded] = useState(() =>
    typeof window !== 'undefined' ? window.innerHeight >= 520 : true,
  );
  const [isCoarseDevice, setIsCoarseDevice] = useState(() =>
    typeof window !== 'undefined'
      ? window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0
      : false,
  );
  const [touchOverride, setTouchOverride] = useState<boolean | null>(null);

  // Sync coarse pointer detection across hybrid laptops/tablets
  useEffect(() => {
    const mq = window.matchMedia('(pointer: coarse)');
    const sync = () => {
      setIsCoarseDevice(mq.matches || navigator.maxTouchPoints > 0);
    };
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  // Reset dock override whenever user explicitly picks a Touch Visibility mode in Settings
  useEffect(() => {
    setTouchOverride(null);
  }, [settings.controls.touchVisibility]);

  const defaultTouchVisible =
    settings.controls.touchVisibility === 'always'
      ? true
      : settings.controls.touchVisibility === 'off'
        ? false
        : isCoarseDevice;
  const touchVisible = touchOverride ?? defaultTouchVisible;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (settingsOpen || matchStatus.state === 'MATCH_ENDED') {
        return;
      }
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
  }, [matchStatus.state, onResetCamera, onReturnToMenu, onSelectPreset, onTogglePause, settingsOpen]);

  return (
    <div
      className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between"
      style={{
        paddingTop: 'max(0.5rem, var(--safe-top))',
        paddingRight: 'max(0.5rem, var(--safe-right))',
        paddingBottom: 'max(0.5rem, var(--safe-bottom))',
        paddingLeft: 'max(0.5rem, var(--safe-left))',
      }}
    >
      {/* Top bar: compact Menu left, broadcast match strip center, active athlete + ball state right */}
      <div className="flex flex-col items-center gap-1.5 sm:gap-2">
        <div className="w-full flex flex-wrap sm:flex-nowrap items-center justify-between gap-1.5 sm:gap-3">
          <div className="flex items-center gap-2 sm:gap-3 px-2.5 sm:px-3.5 py-1 sm:py-1.5 rounded-lg bg-[#08131f]/90 border border-slate-500/30 pointer-events-auto shrink-0">
            <div className="hidden md:block">
              <BrandLogo compact />
            </div>
            <span className="h-5 w-px bg-slate-600/50 hidden md:inline-block" aria-hidden="true" />
            <button
              type="button"
              onClick={onReturnToMenu}
              className="flex items-center gap-1.5 text-xs font-semibold text-slate-200 hover:text-sky-300 transition-colors cursor-pointer whitespace-nowrap shrink-0 min-h-[36px] px-1"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Menu</span>
            </button>
          </div>

          {/* Broadcast Scoreboard */}
          <div className="flex flex-col items-center gap-1 pointer-events-none mx-auto">
            <div
              className="flex items-stretch rounded-lg bg-[#08131f]/95 border border-slate-500/40 overflow-hidden shadow-lg"
              aria-label="Match scoreboard"
            >
              {/* Home Team */}
              <div
                className={`flex items-center gap-1.5 sm:gap-2 px-2 sm:px-3.5 py-1 sm:py-1.5 border-b-2 transition-colors ${
                  matchStatus.possession === 'home'
                    ? 'border-sky-400 bg-sky-500/20 text-white'
                    : 'border-transparent text-slate-200'
                }`}
              >
                <span className="w-2 h-2 sm:w-2.5 sm:h-2.5 rounded-sm bg-sky-500 shrink-0" aria-hidden="true" />
                <span className="hidden md:inline text-xs font-bold tracking-wide">{TEAM_DISPLAY_NAMES.home}</span>
                <span className="md:hidden text-[11px] font-bold tracking-wide">HOME</span>
                <span
                  className="ml-0.5 sm:ml-1 text-base sm:text-xl font-extrabold leading-none tabular-nums text-white"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  {matchStatus.scoreHome}
                </span>
              </div>

              {/* Quarter & Live Match Clock */}
              <div className="flex flex-col items-center justify-center px-2.5 sm:px-4 py-0.5 sm:py-1 bg-slate-900 border-x border-slate-700/80 min-w-[64px] sm:min-w-[78px]">
                <span className="text-[9px] sm:text-[10px] font-bold tracking-[0.16em] text-sky-300 leading-none">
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
                className={`flex items-center gap-1.5 sm:gap-2 px-2 sm:px-3.5 py-1 sm:py-1.5 border-b-2 transition-colors ${
                  matchStatus.possession === 'away'
                    ? 'border-rose-400 bg-rose-500/20 text-white'
                    : 'border-transparent text-slate-200'
                }`}
              >
                <span
                  className="mr-0.5 sm:mr-1 text-base sm:text-xl font-extrabold leading-none tabular-nums text-white"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  {matchStatus.scoreAway}
                </span>
                <span className="hidden md:inline text-xs font-bold tracking-wide">{TEAM_DISPLAY_NAMES.away}</span>
                <span className="md:hidden text-[11px] font-bold tracking-wide">AWAY</span>
                <span className="w-2 h-2 sm:w-2.5 sm:h-2.5 rounded-sm bg-rose-500 shrink-0" aria-hidden="true" />
              </div>
            </div>

            <div className="hidden sm:flex items-center px-2.5 py-0.5 rounded bg-[#08131f]/88 border border-slate-600/35 text-[10px] font-bold tracking-[0.14em] text-amber-300 whitespace-nowrap">
              {MATCH_STATE_LABELS[matchStatus.state]}
            </div>
          </div>

          {/* Active Athlete & Ball Status */}
          <div className="flex items-center gap-1.5 sm:gap-2.5 px-2 sm:px-3 py-1 sm:py-1.5 rounded-lg bg-[#08131f]/86 border border-slate-600/25 text-[11px] sm:text-xs text-slate-300 pointer-events-none shrink-0">
            <span className="font-mono font-bold text-amber-300">{ballStatus.activePlayerLabel}</span>
            <span className="hidden sm:inline" aria-hidden="true">·</span>
            <span className="hidden sm:inline font-semibold text-sky-300">{SWIM_STATE_LABELS[swimState]}</span>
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
                ? `Charge ${Math.round(ballStatus.shotCharge * 100)}%`
                : ballStatus.stealFeedback
                  ? ballStatus.stealFeedback
                  : ballStatus.mode === 'holding'
                    ? 'Holding'
                    : ballStatus.mode === 'pickup'
                      ? 'Pickup'
                      : ballStatus.mode === 'shooting'
                        ? 'Shooting'
                        : ballStatus.mode === 'passing'
                          ? 'Passing'
                          : ballStatus.canSteal
                            ? 'Steal (F)'
                            : ballStatus.carrierLabel
                              ? `${ballStatus.carrierLabel} Ball`
                              : ballStatus.canPickup
                                ? 'Pickup (E)'
                                : 'Loose'}
            </span>
          </div>
        </div>

        {/* Prominent GOAL! Announcement Banner */}
        {matchStatus.goalBannerActive && matchStatus.lastScoringTeam && (
          <div
            className={`px-6 py-2.5 sm:py-3 rounded-xl border-2 text-center shadow-2xl pointer-events-none ${
              matchStatus.lastScoringTeam === 'home'
                ? 'bg-[#06182c]/95 border-sky-400'
                : 'bg-[#2a0b12]/95 border-rose-400'
            }`}
            role="status"
            aria-live="assertive"
          >
            <div
              className="text-2xl sm:text-4xl font-extrabold tracking-[0.18em] text-amber-300 leading-none"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              GOAL!
            </div>
            <div className="mt-1 text-xs sm:text-sm font-bold tracking-wider text-white">
              {TEAM_DISPLAY_NAMES[matchStatus.lastScoringTeam]}
              {matchStatus.lastScorerLabel ? ` · ${matchStatus.lastScorerLabel}` : ''}
            </div>
            <div className="mt-0.5 text-xs font-semibold tracking-widest text-slate-300 tabular-nums">
              {matchStatus.scoreHome} — {matchStatus.scoreAway}
            </div>
          </div>
        )}

        {/* Non-blocking Referee Foul Call Banner */}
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

        {/* Compact Kickoff Countdown Banner */}
        {!matchStatus.goalBannerActive && !matchStatus.foulCallActive && matchStatus.countdown !== null && (
          <div className="px-4 py-1.5 rounded-lg bg-[#08131f]/92 border border-amber-400/50 text-center pointer-events-none">
            <span
              className="text-base sm:text-lg font-extrabold tracking-[0.14em] text-amber-300 tabular-nums"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {matchStatus.countdown === 0 ? 'KICKOFF!' : `SET · ${matchStatus.countdown}`}
            </span>
          </div>
        )}
      </div>

      {/* Customizable Multi-Touch Mobile Overlay */}
      {touchVisible && !settingsOpen && matchStatus.state !== 'MATCH_ENDED' && (
        <MobileTouchControls
          controls={settings.controls}
          ballStatus={ballStatus}
          onTouchInput={onTouchInput}
          onPickupBall={onPickupBall}
          onStartChargeShot={onStartChargeShot}
          onReleaseChargeShot={onReleaseChargeShot}
          onCancelChargeShot={onCancelChargeShot}
          onPassBall={onPassBall}
          onDropBall={onDropBall}
          onStealBall={onStealBall}
          onSwitchPlayer={onSwitchPlayer}
        />
      )}

      {/* Bottom section: charged-shot power meter and collapsible dock */}
      <div className="relative z-30 flex flex-col items-center pointer-events-none">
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
                <span className="absolute inset-y-0 left-1/4 w-px bg-slate-950/75" aria-hidden="true" />
                <span className="absolute inset-y-0 left-1/2 w-px bg-slate-950/75" aria-hidden="true" />
                <span className="absolute inset-y-0 left-3/4 w-px bg-slate-950/75" aria-hidden="true" />
              </div>
            </div>
          );
        })()}

        <button
          type="button"
          onClick={() => setDockExpanded((prev) => !prev)}
          className="pointer-events-auto flex items-center gap-1.5 px-3.5 py-1.5 rounded-t-lg bg-[#08131f]/92 border border-b-0 border-slate-500/30 text-[11px] font-medium tracking-wide text-slate-300 hover:text-white transition-colors cursor-pointer whitespace-nowrap min-h-[34px]"
          aria-expanded={dockExpanded}
        >
          {dockExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
          <span>{dockExpanded ? 'Hide Controls' : 'Show Controls'}</span>
        </button>

        {dockExpanded && (
          <div
            className="bb-scroll-x pointer-events-auto flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3 py-2 rounded-xl bg-[#08131f]/92 border border-slate-500/30 shadow-2xl max-w-[min(1020px,96vw)] overflow-x-auto"
            role="toolbar"
            aria-label="Arena Camera and Environment Controls"
          >
            {/* Camera view preset buttons */}
            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-900/90 border border-slate-700/60 shrink-0">
              {CAMERA_PRESET_LIST.map((preset) => {
                const isActive = preset.id === activePreset;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onSelectPreset(preset.id)}
                    className={`px-2.5 sm:px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 min-h-[38px] ${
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

            <span className="h-6 w-px bg-slate-600/40 shrink-0" aria-hidden="true" />

            {/* Switch Active Athlete */}
            <button
              type="button"
              onClick={onSwitchPlayer}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800/90 hover:bg-slate-700 border border-slate-600/40 text-xs font-medium text-slate-100 transition-colors cursor-pointer whitespace-nowrap shrink-0 min-h-[38px]"
              title="Switch to nearest Home teammate (Q)"
            >
              <RefreshCw className="w-3.5 h-3.5 text-sky-300" />
              <span>Switch</span>
            </button>

            {/* Touch Pad Toggle */}
            <button
              type="button"
              onClick={() => setTouchOverride(!touchVisible)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 min-h-[38px] ${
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
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800/90 hover:bg-slate-700 border border-slate-600/40 text-xs font-medium text-slate-100 transition-colors cursor-pointer whitespace-nowrap shrink-0 min-h-[38px]"
              title="Cycle arena lighting preset"
            >
              <Sun className="w-3.5 h-3.5 text-amber-300" />
              <span>{LIGHTING_LABELS[lightingPreset]}</span>
            </button>

            {/* Reset Camera */}
            <button
              type="button"
              onClick={onResetCamera}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800/90 hover:bg-slate-700 border border-slate-600/40 text-xs font-medium text-slate-100 transition-colors cursor-pointer whitespace-nowrap shrink-0 min-h-[38px]"
              title="Reset camera (C)"
            >
              <RotateCcw className="w-3.5 h-3.5 text-sky-300" />
              <span>Reset</span>
            </button>

            {/* Pause / Resume Match */}
            <button
              type="button"
              onClick={onTogglePause}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 min-h-[38px] ${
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
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800/90 hover:bg-slate-700 border border-slate-600/40 text-xs font-medium text-slate-100 transition-colors cursor-pointer whitespace-nowrap shrink-0 min-h-[38px]"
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
