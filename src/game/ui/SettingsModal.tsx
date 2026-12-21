import { X, RotateCcw } from 'lucide-react';
import { type AISkillLevel } from '../ai/AISkillConfig';
import {
  DEFAULT_SETTINGS,
  type GameSettings,
  type GraphicsQuality,
  type LightingPreset,
} from '../config/SettingsConfig';

interface SettingsModalProps {
  settings: GameSettings;
  onChange: (next: GameSettings) => void;
  onClose: () => void;
}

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

export function SettingsModal({ settings, onChange, onClose }: SettingsModalProps) {
  const update = <K extends keyof GameSettings>(key: K, value: GameSettings[K]) => {
    onChange({ ...settings, [key]: value });
  };

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-[#040a11]/72"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-title"
    >
      <div className="w-full max-w-md max-h-[90vh] flex flex-col rounded-xl bg-[#0a1826] border border-slate-500/35 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-700/70 shrink-0">
          <h2
            id="settings-title"
            className="text-2xl font-bold tracking-[0.06em] text-white"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            SETTINGS
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
            aria-label="Close settings"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="px-6 py-5 flex flex-col gap-5 text-sm overflow-y-auto">
          {/* Graphics Quality */}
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
          </div>

          {/* Lighting Preset */}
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

          {/* AI Defensive Skill */}
          <div className="flex flex-col gap-2">
            <span className="text-xs font-semibold uppercase tracking-[0.12em] text-slate-400">
              AI Defensive Skill
            </span>
            <div className="grid grid-cols-4 gap-1.5 p-1 rounded-lg bg-[#06101a] border border-slate-700/70">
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

          {/* Water Waves */}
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

          {/* Camera Sensitivity */}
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

          {/* Audio */}
          <div className="flex flex-col gap-3 pt-1 border-t border-slate-700/60">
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

          {/* Toggles */}
          <div className="flex flex-col gap-3 pt-1 border-t border-slate-700/60">
            <label className="flex items-center justify-between cursor-pointer py-1">
              <span className="text-slate-200 font-medium">Field Zone Markers &amp; Ropes</span>
              <input
                type="checkbox"
                checked={settings.showFieldZones}
                onChange={(e) => update('showFieldZones', e.target.checked)}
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
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-6 py-4 bg-[#07121d] border-t border-slate-700/70">
          <button
            type="button"
            onClick={() => onChange({ ...DEFAULT_SETTINGS })}
            className="flex items-center gap-1.5 text-xs font-semibold text-slate-400 hover:text-slate-100 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Defaults</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-lg bg-[#0ea5e9] hover:bg-[#38bdf8] text-[#05121d] font-bold text-xs tracking-wide transition-colors cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
