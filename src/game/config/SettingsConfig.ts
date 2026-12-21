import { DEFAULT_AI_SKILL, type AISkillLevel } from '../ai/AISkillConfig';

export type GraphicsQuality = 'ultra' | 'high' | 'medium' | 'low';
export type LightingPreset = 'match' | 'daylight' | 'night';
export type CameraPresetId = 'follow' | 'overview' | 'broadcast' | 'goal' | 'topdown' | 'poolside';
export type AppViewMode = 'menu' | 'arena' | 'exited';

export type ControlMode = 'hybrid' | 'joystick' | 'buttons';
export type TouchControlsVisibility = 'auto' | 'always' | 'off';

export type ControlButtonId =
  | 'shoot'
  | 'pass'
  | 'sprint'
  | 'steal'
  | 'switchPlayer'
  | 'pickup'
  | 'drop'
  | 'tread';

export const CONTROL_BUTTON_IDS: readonly ControlButtonId[] = [
  'shoot',
  'pass',
  'sprint',
  'steal',
  'switchPlayer',
  'pickup',
  'drop',
  'tread',
] as const;

export const CONTROL_BUTTON_META: Record<
  ControlButtonId,
  { label: string; shortLabel: string; description: string }
> = {
  shoot: { label: 'Shoot', shortLabel: 'SHOOT', description: 'Hold to charge power, release to shoot' },
  pass: { label: 'Pass', shortLabel: 'PASS', description: 'Crisp pass toward aimed direction / teammate' },
  sprint: { label: 'Sprint', shortLabel: 'SPRINT', description: 'Hold while swimming to burst forward faster' },
  steal: { label: 'Steal', shortLabel: 'STEAL', description: 'Fast jumping steal lunge toward opponent ball' },
  switchPlayer: { label: 'Switch Player', shortLabel: 'SWITCH', description: 'Switch active control to nearest teammate' },
  pickup: { label: 'Pickup', shortLabel: 'PICKUP', description: 'Collect loose ball within reach' },
  drop: { label: 'Drop Ball', shortLabel: 'DROP', description: 'Release held ball softly into water' },
  tread: { label: 'Tread Water', shortLabel: 'TREAD', description: 'Brake momentum and hold upright treading stance' },
};

export interface ActionButtonConfig {
  enabled: boolean;
  size: number; // 0.75 to 1.45 scale
  opacity: number; // 0.35 to 1.0
  x: number; // normalized viewport % (6 .. 94)
  y: number; // normalized viewport % (14 .. 92)
}

export interface JoystickControlConfig {
  sensitivity: number; // 0.5 to 2.0
  deadZone: number; // 0.04 to 0.35
  size: number; // 0.75 to 1.45
  opacity: number; // 0.35 to 1.0
  x: number; // normalized viewport % (6 .. 94)
  y: number; // normalized viewport % (14 .. 92)
}

export interface DpadControlConfig {
  size: number; // 0.75 to 1.45
  opacity: number; // 0.35 to 1.0
  spacing: number; // 2 to 14 px gap
  x: number; // normalized viewport % (6 .. 94)
  y: number; // normalized viewport % (14 .. 92)
}

export interface ControlLayoutSettings {
  mode: ControlMode;
  touchVisibility: TouchControlsVisibility;
  actionSpacing: number; // 4 to 16 px helper gap
  joystick: JoystickControlConfig;
  dpad: DpadControlConfig;
  buttons: Record<ControlButtonId, ActionButtonConfig>;
}

export type QuarterDurationOption = 120 | 240 | 360 | 480;

export interface GameSettings {
  quality: GraphicsQuality;
  lightingPreset: LightingPreset;
  aiDifficulty: AISkillLevel;
  quarterDurationSeconds: QuarterDurationOption;
  waterWaveIntensity: number; // 0.25 to 1.5
  cameraSensitivity: number; // 0.4 to 1.8
  cameraDistance: number; // 3.5 to 9.0
  cameraHeight: number; // 1.6 to 5.5
  cameraSmoothing: number; // 1.5 to 8.0
  cameraInvertX: boolean;
  cameraInvertY: boolean;
  cameraAutoFollow: boolean;
  showFieldZones: boolean;
  autoOrbitMenu: boolean;
  audioEnabled: boolean;
  masterVolume: number; // 0.0 to 1.0
  controls: ControlLayoutSettings;
}

export function createDefaultControlLayout(): ControlLayoutSettings {
  return {
    mode: 'hybrid',
    touchVisibility: 'auto',
    actionSpacing: 8,
    joystick: {
      sensitivity: 1.0,
      deadZone: 0.12,
      size: 1.0,
      opacity: 0.88,
      x: 16,
      y: 72,
    },
    dpad: {
      size: 1.0,
      opacity: 0.88,
      spacing: 6,
      x: 16,
      y: 72,
    },
    buttons: {
      shoot: { enabled: true, size: 1.15, opacity: 0.92, x: 87, y: 76 },
      pass: { enabled: true, size: 1.0, opacity: 0.9, x: 74, y: 79 },
      sprint: { enabled: true, size: 0.98, opacity: 0.9, x: 88, y: 58 },
      steal: { enabled: true, size: 1.0, opacity: 0.9, x: 75, y: 61 },
      switchPlayer: { enabled: true, size: 0.9, opacity: 0.88, x: 88, y: 42 },
      pickup: { enabled: true, size: 0.96, opacity: 0.9, x: 61, y: 79 },
      tread: { enabled: true, size: 0.92, opacity: 0.86, x: 61, y: 61 },
      drop: { enabled: true, size: 0.85, opacity: 0.84, x: 75, y: 44 },
    },
  };
}

export const DEFAULT_CONTROL_LAYOUT: ControlLayoutSettings = createDefaultControlLayout();

export function createDefaultSettings(): GameSettings {
  return {
    quality: 'high',
    lightingPreset: 'match',
    aiDifficulty: DEFAULT_AI_SKILL,
    quarterDurationSeconds: 480,
    waterWaveIntensity: 0.9,
    cameraSensitivity: 1.0,
    cameraDistance: 5.2,
    cameraHeight: 2.7,
    cameraSmoothing: 3.8,
    cameraInvertX: false,
    cameraInvertY: false,
    cameraAutoFollow: true,
    showFieldZones: true,
    autoOrbitMenu: true,
    audioEnabled: true,
    masterVolume: 0.7,
    controls: createDefaultControlLayout(),
  };
}

export const DEFAULT_SETTINGS: GameSettings = createDefaultSettings();

const STORAGE_KEY = 'bb_waterpolo_settings_v2';
const LEGACY_STORAGE_KEY = 'bb_waterpolo_settings_v1';

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

function validateBoolean(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

export function clampControlPercent(x: number, y: number): { x: number; y: number } {
  return {
    x: Math.round(Math.min(94, Math.max(6, Number.isFinite(x) ? x : 50)) * 10) / 10,
    y: Math.round(Math.min(92, Math.max(14, Number.isFinite(y) ? y : 50)) * 10) / 10,
  };
}

/**
 * Computes pixel coordinates clamped cleanly inside the viewport and safe-area insets
 * so custom controls never clip off-screen across portrait/landscape/tablet sizes.
 */
export function resolveClampedControlPixels(
  percentX: number,
  percentY: number,
  viewportW: number,
  viewportH: number,
  elementHalfW: number,
  elementHalfH: number,
  safeInsets: { top: number; right: number; bottom: number; left: number },
): { left: number; top: number } {
  const minX = safeInsets.left + elementHalfW + 6;
  const maxX = Math.max(minX, viewportW - safeInsets.right - elementHalfW - 6);
  const minY = safeInsets.top + elementHalfH + 46; // Stay below top broadcast scoreboard
  const maxY = Math.max(minY, viewportH - safeInsets.bottom - elementHalfH - 8);

  const desiredX = (clampControlPercent(percentX, percentY).x / 100) * viewportW;
  const desiredY = (clampControlPercent(percentX, percentY).y / 100) * viewportH;

  return {
    left: Math.min(maxX, Math.max(minX, desiredX)),
    top: Math.min(maxY, Math.max(minY, desiredY)),
  };
}

/**
 * Maps analog joystick pixel offset into normalized SwimmingPhysics axes:
 *   - forward: +1 forward, -1 backward
 *   - turn: +1 left, -1 right (matching SwimmingPhysics yaw convention)
 * Applies dead-zone and sensitivity cleanly without overshoot or NaN.
 */
export function computeJoystickAxes(
  dxPixels: number,
  dyPixels: number,
  maxRadiusPx: number,
  deadZone: number,
  sensitivity: number,
): { forward: number; turn: number; stickX: number; stickY: number; magnitude: number } {
  const radius = Math.max(12, maxRadiusPx);
  const rawDist = Math.hypot(dxPixels, dyPixels);
  if (!Number.isFinite(rawDist) || rawDist <= 0.0001) {
    return { forward: 0, turn: 0, stickX: 0, stickY: 0, magnitude: 0 };
  }

  const clampedDist = Math.min(rawDist, radius);
  const dirX = dxPixels / rawDist;
  const dirY = dyPixels / rawDist;
  const norm = clampedDist / radius;
  const dz = Math.min(0.45, Math.max(0.02, deadZone));
  const sens = Math.min(2.2, Math.max(0.4, sensitivity));

  if (norm <= dz) {
    return {
      forward: 0,
      turn: 0,
      stickX: dirX * clampedDist,
      stickY: dirY * clampedDist,
      magnitude: 0,
    };
  }

  const rescaled = (norm - dz) / (1 - dz);
  const curved = Math.min(1, rescaled * sens);
  const forward = Math.max(-1, Math.min(1, -dirY * curved));
  const turn = Math.max(-1, Math.min(1, -dirX * curved));

  return {
    forward,
    turn,
    stickX: dirX * clampedDist,
    stickY: dirY * clampedDist,
    magnitude: curved,
  };
}

function sanitizeControlLayout(raw: unknown): ControlLayoutSettings {
  const defaults = createDefaultControlLayout();
  if (!raw || typeof raw !== 'object') return defaults;
  const obj = raw as Partial<ControlLayoutSettings>;

  const mode: ControlMode =
    obj.mode === 'hybrid' || obj.mode === 'joystick' || obj.mode === 'buttons'
      ? obj.mode
      : defaults.mode;

  const touchVisibility: TouchControlsVisibility =
    obj.touchVisibility === 'auto' || obj.touchVisibility === 'always' || obj.touchVisibility === 'off'
      ? obj.touchVisibility
      : defaults.touchVisibility;

  const jRaw = (obj.joystick ?? {}) as Partial<JoystickControlConfig>;
  const jPos = clampControlPercent(
    clampNumber(jRaw.x, 6, 94, defaults.joystick.x),
    clampNumber(jRaw.y, 14, 92, defaults.joystick.y),
  );

  const dRaw = (obj.dpad ?? {}) as Partial<DpadControlConfig>;
  const dPos = clampControlPercent(
    clampNumber(dRaw.x, 6, 94, defaults.dpad.x),
    clampNumber(dRaw.y, 14, 92, defaults.dpad.y),
  );

  const rawButtons = (obj.buttons ?? {}) as Partial<Record<ControlButtonId, Partial<ActionButtonConfig>>>;
  const buttons = { ...defaults.buttons };
  for (const id of CONTROL_BUTTON_IDS) {
    const def = defaults.buttons[id];
    const bRaw = rawButtons[id];
    if (bRaw && typeof bRaw === 'object') {
      const pos = clampControlPercent(
        clampNumber(bRaw.x, 6, 94, def.x),
        clampNumber(bRaw.y, 14, 92, def.y),
      );
      buttons[id] = {
        enabled: validateBoolean(bRaw.enabled, def.enabled),
        size: clampNumber(bRaw.size, 0.75, 1.45, def.size),
        opacity: clampNumber(bRaw.opacity, 0.35, 1.0, def.opacity),
        x: pos.x,
        y: pos.y,
      };
    } else {
      buttons[id] = { ...def };
    }
  }

  return {
    mode,
    touchVisibility,
    actionSpacing: clampNumber(obj.actionSpacing, 2, 18, defaults.actionSpacing),
    joystick: {
      sensitivity: clampNumber(jRaw.sensitivity, 0.5, 2.0, defaults.joystick.sensitivity),
      deadZone: clampNumber(jRaw.deadZone, 0.04, 0.35, defaults.joystick.deadZone),
      size: clampNumber(jRaw.size, 0.75, 1.45, defaults.joystick.size),
      opacity: clampNumber(jRaw.opacity, 0.35, 1.0, defaults.joystick.opacity),
      x: jPos.x,
      y: jPos.y,
    },
    dpad: {
      size: clampNumber(dRaw.size, 0.75, 1.45, defaults.dpad.size),
      opacity: clampNumber(dRaw.opacity, 0.35, 1.0, defaults.dpad.opacity),
      spacing: clampNumber(dRaw.spacing, 2, 14, defaults.dpad.spacing),
      x: dPos.x,
      y: dPos.y,
    },
    buttons,
  };
}

export function sanitizeSettings(raw: unknown): GameSettings {
  const defaults = createDefaultSettings();
  if (!raw || typeof raw !== 'object') return defaults;
  const parsed = raw as Partial<GameSettings>;

  const qDur = parsed.quarterDurationSeconds;
  const quarterDurationSeconds: QuarterDurationOption =
    qDur === 120 || qDur === 240 || qDur === 360 || qDur === 480
      ? qDur
      : defaults.quarterDurationSeconds;

  return {
    quality:
      parsed.quality === 'ultra' ||
      parsed.quality === 'high' ||
      parsed.quality === 'medium' ||
      parsed.quality === 'low'
        ? parsed.quality
        : defaults.quality,
    lightingPreset:
      parsed.lightingPreset === 'match' ||
      parsed.lightingPreset === 'daylight' ||
      parsed.lightingPreset === 'night'
        ? parsed.lightingPreset
        : defaults.lightingPreset,
    aiDifficulty:
      parsed.aiDifficulty === 'beginner' ||
      parsed.aiDifficulty === 'intermediate' ||
      parsed.aiDifficulty === 'advanced' ||
      parsed.aiDifficulty === 'professional'
        ? parsed.aiDifficulty
        : defaults.aiDifficulty,
    quarterDurationSeconds,
    waterWaveIntensity: clampNumber(parsed.waterWaveIntensity, 0.25, 1.5, defaults.waterWaveIntensity),
    cameraSensitivity: clampNumber(parsed.cameraSensitivity, 0.4, 1.8, defaults.cameraSensitivity),
    cameraDistance: clampNumber(parsed.cameraDistance, 3.5, 9.0, defaults.cameraDistance),
    cameraHeight: clampNumber(parsed.cameraHeight, 1.6, 5.5, defaults.cameraHeight),
    cameraSmoothing: clampNumber(parsed.cameraSmoothing, 1.5, 8.0, defaults.cameraSmoothing),
    cameraInvertX: validateBoolean(parsed.cameraInvertX, defaults.cameraInvertX),
    cameraInvertY: validateBoolean(parsed.cameraInvertY, defaults.cameraInvertY),
    cameraAutoFollow: validateBoolean(parsed.cameraAutoFollow, defaults.cameraAutoFollow),
    showFieldZones: validateBoolean(parsed.showFieldZones, defaults.showFieldZones),
    autoOrbitMenu: validateBoolean(parsed.autoOrbitMenu, defaults.autoOrbitMenu),
    audioEnabled: validateBoolean(parsed.audioEnabled, defaults.audioEnabled),
    masterVolume: clampNumber(parsed.masterVolume, 0, 1, defaults.masterVolume),
    controls: sanitizeControlLayout(parsed.controls),
  };
}

export function loadSettings(): GameSettings {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return createDefaultSettings();
    }
    const raw =
      window.localStorage.getItem(STORAGE_KEY) ??
      window.localStorage.getItem(LEGACY_STORAGE_KEY);
    if (!raw) return createDefaultSettings();
    const parsed: unknown = JSON.parse(raw);
    return sanitizeSettings(parsed);
  } catch {
    return createDefaultSettings();
  }
}

export function saveSettings(settings: GameSettings): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const sanitized = sanitizeSettings(settings);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(sanitized));
  } catch {
    // Ignore storage quota or private browsing failures cleanly
  }
}
