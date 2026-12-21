import { DEFAULT_AI_SKILL, type AISkillLevel } from '../ai/AISkillConfig';

export type GraphicsQuality = 'ultra' | 'high' | 'medium' | 'low';
export type LightingPreset = 'match' | 'daylight' | 'night';
export type CameraPresetId = 'follow' | 'overview' | 'broadcast' | 'goal' | 'topdown' | 'poolside';
export type AppViewMode = 'menu' | 'arena' | 'exited';

export interface GameSettings {
  quality: GraphicsQuality;
  lightingPreset: LightingPreset;
  aiDifficulty: AISkillLevel;
  waterWaveIntensity: number; // 0.25 to 1.5
  cameraSensitivity: number; // 0.4 to 1.8
  showFieldZones: boolean;
  autoOrbitMenu: boolean;
  audioEnabled: boolean;
  masterVolume: number; // 0.0 to 1.0
}

export const DEFAULT_SETTINGS: GameSettings = {
  quality: 'high',
  lightingPreset: 'match',
  aiDifficulty: DEFAULT_AI_SKILL,
  waterWaveIntensity: 0.9,
  cameraSensitivity: 1.0,
  showFieldZones: true,
  autoOrbitMenu: true,
  audioEnabled: true,
  masterVolume: 0.7,
};

const STORAGE_KEY = 'bb_waterpolo_settings_v1';

export function loadSettings(): GameSettings {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<GameSettings>;
    return {
      quality:
        parsed.quality === 'ultra' ||
        parsed.quality === 'high' ||
        parsed.quality === 'medium' ||
        parsed.quality === 'low'
          ? parsed.quality
          : DEFAULT_SETTINGS.quality,
      lightingPreset:
        parsed.lightingPreset === 'match' ||
        parsed.lightingPreset === 'daylight' ||
        parsed.lightingPreset === 'night'
          ? parsed.lightingPreset
          : DEFAULT_SETTINGS.lightingPreset,
      aiDifficulty:
        parsed.aiDifficulty === 'beginner' ||
        parsed.aiDifficulty === 'intermediate' ||
        parsed.aiDifficulty === 'advanced' ||
        parsed.aiDifficulty === 'professional'
          ? parsed.aiDifficulty
          : DEFAULT_SETTINGS.aiDifficulty,
      waterWaveIntensity:
        typeof parsed.waterWaveIntensity === 'number' && Number.isFinite(parsed.waterWaveIntensity)
          ? Math.min(1.5, Math.max(0.25, parsed.waterWaveIntensity))
          : DEFAULT_SETTINGS.waterWaveIntensity,
      cameraSensitivity:
        typeof parsed.cameraSensitivity === 'number' && Number.isFinite(parsed.cameraSensitivity)
          ? Math.min(1.8, Math.max(0.4, parsed.cameraSensitivity))
          : DEFAULT_SETTINGS.cameraSensitivity,
      showFieldZones:
        typeof parsed.showFieldZones === 'boolean'
          ? parsed.showFieldZones
          : DEFAULT_SETTINGS.showFieldZones,
      autoOrbitMenu:
        typeof parsed.autoOrbitMenu === 'boolean'
          ? parsed.autoOrbitMenu
          : DEFAULT_SETTINGS.autoOrbitMenu,
      audioEnabled:
        typeof parsed.audioEnabled === 'boolean'
          ? parsed.audioEnabled
          : DEFAULT_SETTINGS.audioEnabled,
      masterVolume:
        typeof parsed.masterVolume === 'number' && Number.isFinite(parsed.masterVolume)
          ? Math.min(1, Math.max(0, parsed.masterVolume))
          : DEFAULT_SETTINGS.masterVolume,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: GameSettings): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota or private browsing failures cleanly
  }
}
