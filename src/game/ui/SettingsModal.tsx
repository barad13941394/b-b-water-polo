import { useEffect, useState } from 'react';
import {
  Camera,
  Gamepad2,
  Monitor,
  RotateCcw,
  Sliders,
  Volume2,
  X,
} from 'lucide-react';
import { type AISkillLevel } from '../ai/AISkillConfig';
import {
  createDefaultSettings,
  type ControlMode,
  type GameSettings,
  type GraphicsQuality,
  type LightingPreset,
  type QuarterDurationOption,
  type TouchControlsVisibility,
} from '../config/SettingsConfig';
import { ControlLayoutPreview } from './ControlLayoutPreview';

interface SettingsModalProps {
  settings: GameSettings;
  onChange: (next: GameSettings) => void;
  onClose: () => void;
}

type SettingsTabId = 'controls' | 'camera' | 'graphics' | 'audio' | 'gameplay';

const TABS: { id: SettingsTabId; label: string }[] = [
  { id: 'controls', label: 'Controls' },
  { id: 'camera', label: 'Camera' },
  { id: 'graphics', label: 'Graphics' },
  { id: 'audio', label: 'Audio' },
  { id: 'gameplay', label: 'Gameplay' },
];

const CONTROL_MODE_OPTIONS: { value: ControlMode; label: string; hint: string }[] = [
  { value: 'hybrid', label: 'Hybrid', hint: 'Joystick + Action Buttons' },
  { value: 'joystick', label: 'Joystick', hint: '360° Analog Stick' },
  { value: 'buttons', label: 'D-Pad', hint: '4-Way Simultaneous' },
];

const TOUCH_VISIBILITY_OPTIONS: { value: TouchControlsVisibility; label: string }[] = [
  { value: 'auto', label: 'Auto' },
  { value: 'always', label: 'Always On' },
  { value: 'off', label: 'Off' },
];

const QUALITY_OPTIONS: { value: GraphicsQuality; label: string }[] = [
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Medium' },
  { value: 'high', label: 'High' },
  { value: 'ultra', label: 'Ultra' },
];

const LIGHTING_OPTIONS: { value: LightingPreset; label: string }[] = [
  { value: 'match', label: 'Match' },
  { value: 'daylight', label: 'Daylight' },
  { value: 'night', label: 'Night' },
];

const AI_SKILL_OPTIONS: { value: AISkillLevel; label: string }[] = [
  { value: 'beginner', label: 'Beginner' },
  { value: 'intermediate', label: 'Mid' },
  { value: 'advanced', label: 'Advanced' },
  { value: 'professional', label: 'Pro' },
];

const QUARTER_DURATION_OPTIONS: { value: QuarterDurationOption; label: string }[] = [
  { value: 120, label: '2:00' },
  { value: 240, label: '4:00' },
  { value: 360, label: '6:00' },
  { value: 480, label: '8:00' },
];

export function SettingsModal({ settings, onChange, onClose }: SettingsModalProps) {
  const [activeTab, setActiveTab] = useState<SettingsTabId>('controls');

  const update = <K extends keyof GameSettings>(key: K, value: GameSettings[K]) => {
    onChange({ ...settings, [key]: value });
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [onClose]);

  const tabIcon = (id: SettingsTabId) => {
    switch (id) {
      case 'controls':
        return <Gamepad2 className="w-3.5 h-3.5 shrink-0" />;
      case 'camera':
        return <Camera className="w-3.5 h-3.5 shrink-0" />;
      case 'graphics':
        return <Monitor className="w-3.5 h-3.5 shrink-0" />;
      case 'audio':
        return <Volume2 className="w-3.5 h-3.5 shrink-0" />;
      case 'gameplay':
        return <Sliders className="w-3.5 h-3.5 shrink-0" />;
    }
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#040a11]/78"
      style={{
        paddingTop: 'max(0.75rem, var(--safe-top))',
        paddingRight: 'max(0.75rem, var(--safe-right))',
        paddingBottom: 'max(0.75rem, var(--safe-bottom))',
        paddingLeft: 'max(0.75rem, var(--safe-left))',
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-title"
    >
      <div className="w-full max-w-xl max-h-[calc(100dvh-1.5rem)] flex flex-col rounded-xl bg-[#0a1826] border border-slate-500/40 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-4 sm:px-6 py-3 sm:py-4 border-b border-slate-700/70 shrink-0">
          <h2
            id="settings-title"
            className="text-xl sm:text-2xl font-bold tracking-[0.06em] text-white"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            SETTINGS
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
            aria-label="Close settings"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Category Tabs */}
        <div
          className="bb-scroll-x flex items-center gap-1.5 px-4 sm:px-6 py-2.5 bg-[#07131f] border-b border-slate-700/60 overflow-x-auto shrink-0"
          role="tablist"
          aria-label="Settings categories"
        >
          {TABS.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold tracking-wide transition-colors cursor-pointer whitespace-nowrap shrink-0 min-h-[38px] ${
                  isActive
                    ? 'bg-[#0ea5e9] text-[#05121d]'
                    : 'bg-slate-900/90 text-slate-300 hover:text-white hover:bg-slate-800 border border-slate-700/60'
                }`}
              >
                {tabIcon(tab.id)}
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Scrollable Body */}
        <div className="bb-modal-scroll px-4 sm:px-6 py-4 sm:py-5 flex flex-col gap-5 text-sm overflow-y-auto">
          {activeTab === 'controls' && (
            <>
              {/* Movement Control Scheme */}
              <div className="flex flex-col gap-2">
                <span className="text-xs font-semibold uppercase tracking-[0.12em] text-slate-400">
                  Mobile Control Scheme
                </span>
                <div className="grid grid-cols-3 gap-1.5 p-1 rounded-lg bg-[#06101a] border border-slate-700/70">
                  {CONTROL_MODE_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() =>
                        update('controls', {
                          ...settings.controls,
                          mode: opt.value,
                        })
                      }
                      className={`py-2 px-1.5 rounded-md text-center transition-colors cursor-pointer ${
                        settings.controls.mode === opt.value
                          ? 'bg-[#0ea5e9] text-[#05121d]'
                          : 'text-slate-300 hover:text-white hover:bg-slate-800'
                      }`}
                    >
                      <div className="text-xs font-bold leading-tight">{opt.label}</div>
                      <div
                        className={`text-[10px] leading-tight mt-0.5 ${
                          settings.controls.mode === opt.value ? 'text-[#05121d]/80' : 'text-slate-400'
                        }`}
                      >
                        {opt.hint}
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Touch Overlay Visibility */}
              <div className="flex flex-col gap-2">
                <span className="text-xs font-semibold uppercase tracking-[0.12em] text-slate-400">
                  On-Screen Touch Overlay
                </span>
                <div className="grid grid-cols-3 gap-1.5 p-1 rounded-lg bg-[#06101a] border border-slate-700/70">
                  {TOUCH_VISIBILITY_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() =>
                        update('controls', {
                          ...settings.controls,
                          touchVisibility: opt.value,
                        })
                      }
                      className={`py-2 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                        settings.controls.touchVisibility === opt.value
                          ? 'bg-[#0ea5e9] text-[#05121d]'
                          : 'text-slate-300 hover:text-white hover:bg-slate-800'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Live Interactive Control Layout Editor */}
              <div className="pt-2 border-t border-slate-700/60">
                <ControlLayoutPreview
                  controls={settings.controls}
                  onChange={(nextControls) => update('controls', nextControls)}
                />
              </div>

              {/* Desktop Keybinding Reference */}
              <div className="p-3 rounded-lg bg-[#06101a] border border-slate-700/60 text-xs text-slate-300">
                <div className="font-bold text-slate-200 uppercase tracking-wider text-[11px] mb-1.5">
                  Desktop Keyboard &amp; Mouse
                </div>
                <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-[11px] text-slate-400">
                  <span>WASD / Arrows · Swim</span>
                  <span>Shift · Sprint burst</span>
                  <span>Hold RMB · Charge &amp; Shoot</span>
                  <span>LMB · Pass toward aim</span>
                  <span>F · Jumping Steal</span>
                  <span>E / G · Pickup / Drop</span>
                  <span>Q / Tab · Switch Athlete</span>
                  <span>Space · Tread Water</span>
                </div>
              </div>
            </>
          )}

          {activeTab === 'camera' && (
            <>
              <label className="flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-[0.12em] text-slate-400">
                    Camera Sensitivity
                  </span>
                  <span className="font-mono text-xs text-sky-300 tabular-nums">
                    {settings.cameraSensitivity.toFixed(1)}×
                  </span>
                </div>
                <input
                  type="range"
                  min={0.4}
                  max={1.8}
                  step={0.1}
                  value={settings.cameraSensitivity}
                  onChange={(e) => update('cameraSensitivity', Number(e.target.value))}
                  className="bb-slider"
                />
              </label>

              <label className="flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-[0.12em] text-slate-400">
                    Follow Distance
                  </span>
                  <span className="font-mono text-xs text-sky-300 tabular-nums">
                    {settings.cameraDistance.toFixed(1)}m
                  </span>
                </div>
                <input
                  type="range"
                  min={3.5}
                  max={9.0}
                  step={0.2}
                  value={settings.cameraDistance}
                  onChange={(e) => update('cameraDistance', Number(e.target.value))}
                  className="bb-slider"
                />
              </label>

              <label className="flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-[0.12em] text-slate-400">
                    Camera Height
                  </span>
                  <span className="font-mono text-xs text-sky-300 tabular-nums">
                    {settings.cameraHeight.toFixed(1)}m
                  </span>
                </div>
                <input
                  type="range"
                  min={1.6}
                  max={5.5}
                  step={0.1}
                  value={settings.cameraHeight}
                  onChange={(e) => update('cameraHeight', Number(e.target.value))}
                  className="bb-slider"
                />
              </label>

              <label className="flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-[0.12em] text-slate-400">
                    Follow Smoothing
                  </span>
                  <span className="font-mono text-xs text-sky-300 tabular-nums">
                    {settings.cameraSmoothing.toFixed(1)}
                  </span>
                </div>
                <input
                  type="range"
                  min={1.5}
                  max={8.0}
                  step={0.2}
                  value={settings.cameraSmoothing}
                  onChange={(e) => update('cameraSmoothing', Number(e.target.value))}
                  className="bb-slider"
                />
              </label>

              <div className="flex flex-col gap-3 pt-2 border-t border-slate-700/60">
                <label className="flex items-center justify-between cursor-pointer py-1">
                  <span className="text-slate-200 font-medium">Auto-Follow Behind Swimmer</span>
                  <input
                    type="checkbox"
                    checked={settings.cameraAutoFollow}
                    onChange={(e) => update('cameraAutoFollow', e.target.checked)}
                    className="w-4 h-4 accent-[#0ea5e9] cursor-pointer"
                  />
                </label>
                <label className="flex items-center justify-between cursor-pointer py-1">
                  <span className="text-slate-200 font-medium">Invert Camera Horizontal (X)</span>
                  <input
                    type="checkbox"
                    checked={settings.cameraInvertX}
                    onChange={(e) => update('cameraInvertX', e.target.checked)}
                    className="w-4 h-4 accent-[#0ea5e9] cursor-pointer"
                  />
                </label>
                <label className="flex items-center justify-between cursor-pointer py-1">
                  <span className="text-slate-200 font-medium">Invert Camera Vertical (Y)</span>
                  <input
                    type="checkbox"
                    checked={settings.cameraInvertY}
                    onChange={(e) => update('cameraInvertY', e.target.checked)}
                    className="w-4 h-4 accent-[#0ea5e9] cursor-pointer"
                  />
                </label>
                <label className="flex items-center justify-between cursor-pointer py-1">
                  <span className="text-slate-200 font-medium">Menu Camera Orbit</span>
                  <input
                    type="checkbox"
                    checked={settings.autoOrbitMenu}
                    onChange={(e) => update('autoOrbitMenu', e.target.checked)}
                    className="w-4 h-4 accent-[#0ea5e9] cursor-pointer"
                  />
                </label>
              </div>
            </>
          )}

          {activeTab === 'graphics' && (
            <>
              <div className="flex flex-col gap-2">
                <span className="text-xs font-semibold uppercase tracking-[0.12em] text-slate-400">
                  Graphics Quality
                </span>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1 rounded-lg bg-[#06101a] border border-slate-700/70">
                  {QUALITY_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => update('quality', opt.value)}
                      className={`py-2 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                        settings.quality === opt.value
                          ? 'bg-[#0ea5e9] text-[#05121d]'
                          : 'text-slate-300 hover:text-white hover:bg-slate-800'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <p className="text-[11px] text-slate-400">
                  Controls shadow resolution, mobile pixel-ratio cap, and water/buoy update cadence.
                </p>
              </div>

              <div className="flex flex-col gap-2">
                <span className="text-xs font-semibold uppercase tracking-[0.12em] text-slate-400">
                  Arena Lighting
                </span>
                <div className="grid grid-cols-3 gap-1.5 p-1 rounded-lg bg-[#06101a] border border-slate-700/70">
                  {LIGHTING_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => update('lightingPreset', opt.value)}
                      className={`py-2 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                        settings.lightingPreset === opt.value
                          ? 'bg-[#0ea5e9] text-[#05121d]'
                          : 'text-slate-300 hover:text-white hover:bg-slate-800'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <label className="flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-[0.12em] text-slate-400">
                    Water Wave Intensity
                  </span>
                  <span className="font-mono text-xs text-sky-300 tabular-nums">
                    {Math.round(settings.waterWaveIntensity * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0.25}
                  max={1.5}
                  step={0.05}
                  value={settings.waterWaveIntensity}
                  onChange={(e) => update('waterWaveIntensity', Number(e.target.value))}
                  className="bb-slider"
                />
              </label>
            </>
          )}

          {activeTab === 'audio' && (
            <div className="flex flex-col gap-4">
              <label className="flex items-center justify-between cursor-pointer py-1">
                <span className="text-slate-200 font-medium">Match Audio &amp; Whistle</span>
                <input
                  type="checkbox"
                  checked={settings.audioEnabled}
                  onChange={(e) => update('audioEnabled', e.target.checked)}
                  className="w-4 h-4 accent-[#0ea5e9] cursor-pointer"
                />
              </label>

              <label className="flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-[0.12em] text-slate-400">
                    Master Volume
                  </span>
                  <span className="font-mono text-xs text-sky-300 tabular-nums">
                    {Math.round(settings.masterVolume * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={settings.masterVolume}
                  disabled={!settings.audioEnabled}
                  onChange={(e) => update('masterVolume', Number(e.target.value))}
                  className="bb-slider disabled:opacity-40"
                />
              </label>
            </div>
          )}

          {activeTab === 'gameplay' && (
            <>
              <div className="flex flex-col gap-2">
                <span className="text-xs font-semibold uppercase tracking-[0.12em] text-slate-400">
                  AI Defensive Skill
                </span>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1 rounded-lg bg-[#06101a] border border-slate-700/70">
                  {AI_SKILL_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => update('aiDifficulty', opt.value)}
                      className={`py-2 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                        settings.aiDifficulty === opt.value
                          ? 'bg-[#0ea5e9] text-[#05121d]'
                          : 'text-slate-300 hover:text-white hover:bg-slate-800'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <span className="text-xs font-semibold uppercase tracking-[0.12em] text-slate-400">
                  Quarter Duration
                </span>
                <div className="grid grid-cols-4 gap-1.5 p-1 rounded-lg bg-[#06101a] border border-slate-700/70">
                  {QUARTER_DURATION_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => update('quarterDurationSeconds', opt.value)}
                      className={`py-2 rounded-md text-xs font-semibold font-mono transition-colors cursor-pointer ${
                        settings.quarterDurationSeconds === opt.value
                          ? 'bg-[#0ea5e9] text-[#05121d]'
                          : 'text-slate-300 hover:text-white hover:bg-slate-800'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <p className="text-[11px] text-slate-400">
                  Applies immediately to quarter clock capacity and subsequent periods.
                </p>
              </div>

              <div className="flex flex-col gap-3 pt-2 border-t border-slate-700/60">
                <label className="flex items-center justify-between cursor-pointer py-1">
                  <span className="text-slate-200 font-medium">Field Zone Markers &amp; Ropes</span>
                  <input
                    type="checkbox"
                    checked={settings.showFieldZones}
                    onChange={(e) => update('showFieldZones', e.target.checked)}
                    className="w-4 h-4 accent-[#0ea5e9] cursor-pointer"
                  />
                </label>
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-4 sm:px-6 py-3 sm:py-4 bg-[#07121d] border-t border-slate-700/70 shrink-0">
          <button
            type="button"
            onClick={() => onChange(createDefaultSettings())}
            className="flex items-center gap-1.5 min-h-[44px] px-2 text-xs font-semibold text-slate-400 hover:text-slate-100 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Defaults</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-5 py-2 rounded-lg bg-[#0ea5e9] hover:bg-[#38bdf8] text-[#05121d] font-bold text-xs tracking-wide transition-colors cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
