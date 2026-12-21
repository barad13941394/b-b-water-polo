/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { WaterPoloEngine } from './game/core/Engine';
import { isWebGLAvailable } from './game/core/RendererGuard';
import {
  loadSettings,
  saveSettings,
  type AppViewMode,
  type CameraPresetId,
  type GameSettings,
  type LightingPreset,
} from './game/config/SettingsConfig';
import { MainMenu } from './game/ui/MainMenu';
import { ArenaHud } from './game/ui/ArenaHud';
import { SettingsModal } from './game/ui/SettingsModal';
import { MatchEndModal } from './game/ui/MatchEndModal';
import { ExitOverlay } from './game/ui/ExitOverlay';
import { WebGLFallback } from './game/ui/WebGLFallback';
import type { TouchInputState } from './game/player/PlayerController';
import type { SwimState } from './game/player/SwimmingPhysics';
import type { BallHudStatus, MatchHudStatus } from './game/scene/ArenaScene';

const LIGHTING_ORDER: readonly LightingPreset[] = ['match', 'daylight', 'night'];

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<WaterPoloEngine | null>(null);
  const initialSettingsRef = useRef<GameSettings>(loadSettings());

  const [settings, setSettings] = useState<GameSettings>(() => initialSettingsRef.current);
  const [viewMode, setViewMode] = useState<AppViewMode>('menu');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [activePreset, setActivePreset] = useState<CameraPresetId>('follow');
  const [swimState, setSwimState] = useState<SwimState>('treading');
  const [ballStatus, setBallStatus] = useState<BallHudStatus>({
    mode: 'loose',
    canPickup: false,
    canSteal: false,
    possession: 'none',
    carrierLabel: null,
    activePlayerLabel: '#7 DR',
    shotCharge: 0,
    stealState: 'NORMAL_SWIMMING',
    stealFeedback: null,
  });
  const [matchStatus, setMatchStatus] = useState<MatchHudStatus>(() => ({
    state: 'PRE_MATCH',
    countdown: null,
    possession: 'none',
    attackingTeam: 'none',
    carrierLabel: null,
    activePlayerLabel: '#7 DR',
    isPaused: false,
    scoreHome: 0,
    scoreAway: 0,
    period: 1,
    clockSeconds: initialSettingsRef.current.quarterDurationSeconds,
    lastScoringTeam: null,
    lastScorerLabel: null,
    goalBannerActive: false,
    foulCallActive: false,
    foulReason: null,
    foulTeam: null,
  }));
  const [webglError, setWebglError] = useState<string | null>(null);
  const [contextLost, setContextLost] = useState(false);

  // Mount Three.js engine exactly once inside isolated DOM container
  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    if (!isWebGLAvailable()) {
      setWebglError('Your browser or device does not have WebGL enabled. Please enable hardware acceleration and reload.');
      return;
    }

    try {
      const engine = new WaterPoloEngine(mount, initialSettingsRef.current, {
        onPresetChanged: (preset) => setActivePreset(preset),
        onPlayerStateChanged: (nextState) => setSwimState(nextState),
        onBallStatusChanged: (nextBall) => setBallStatus(nextBall),
        onMatchStatusChanged: (nextMatch) => setMatchStatus(nextMatch),
        onContextLost: () => setContextLost(true),
        onContextRestored: () => setContextLost(false),
      });
      engineRef.current = engine;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unexpected WebGL initialization error.';
      setWebglError(message);
    }

    return () => {
      engineRef.current?.dispose();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    const locked =
      settingsOpen || (viewMode === 'arena' && matchStatus.state === 'MATCH_ENDED');
    engineRef.current?.setModalInputLocked(locked);
  }, [matchStatus.state, settingsOpen, viewMode]);

  const handleSettingsChange = useCallback((next: GameSettings) => {
    setSettings(next);
    saveSettings(next);
    engineRef.current?.applySettings(next);
  }, []);

  const handlePlay = useCallback(() => {
    setSettingsOpen(false);
    setViewMode('arena');
    engineRef.current?.setMode('arena');
  }, []);

  const handleRestartMatch = useCallback(() => {
    setSettingsOpen(false);
    setViewMode('arena');
    engineRef.current?.restartMatch();
  }, []);

  const handleReturnToMenu = useCallback(() => {
    setSettingsOpen(false);
    setViewMode('menu');
    engineRef.current?.setMode('menu');
  }, []);

  const handleExit = useCallback(() => {
    setSettingsOpen(false);
    setViewMode('exited');
    engineRef.current?.setMode('exited');
  }, []);

  const handleSelectPreset = useCallback((id: CameraPresetId) => {
    setActivePreset(id);
    engineRef.current?.setCameraPreset(id);
  }, []);

  const handleTouchInput = useCallback((input: TouchInputState) => {
    engineRef.current?.setTouchInput(input);
  }, []);

  const handlePickupBall = useCallback(() => {
    engineRef.current?.requestPickupBall();
  }, []);

  const handleStartChargeShot = useCallback(() => {
    engineRef.current?.startChargeShot();
  }, []);

  const handleReleaseChargeShot = useCallback(() => {
    engineRef.current?.releaseChargeShot();
  }, []);

  const handleCancelChargeShot = useCallback(() => {
    engineRef.current?.cancelChargeShot();
  }, []);

  const handlePassBall = useCallback(() => {
    engineRef.current?.requestPassBall();
  }, []);

  const handleDropBall = useCallback(() => {
    engineRef.current?.requestDropBall();
  }, []);

  const handleStealBall = useCallback(() => {
    engineRef.current?.requestStealBall();
  }, []);

  const handleSwitchPlayer = useCallback(() => {
    engineRef.current?.switchPlayer();
  }, []);

  const handleTogglePause = useCallback(() => {
    engineRef.current?.toggleMatchPause();
  }, []);

  const handleResetCamera = useCallback(() => {
    setActivePreset('overview');
    engineRef.current?.resetCamera();
  }, []);

  const handleCycleLighting = useCallback(() => {
    setSettings((prev) => {
      const idx = LIGHTING_ORDER.indexOf(prev.lightingPreset);
      const nextLighting = LIGHTING_ORDER[(idx + 1) % LIGHTING_ORDER.length];
      const next = { ...prev, lightingPreset: nextLighting };
      saveSettings(next);
      engineRef.current?.applySettings(next);
      return next;
    });
  }, []);

  return (
    <main className="relative w-full h-full overflow-hidden bg-[#07111b]">
      {/* Dedicated isolated WebGL canvas container */}
      <div ref={canvasMountRef} className="absolute inset-0 w-full h-full z-0" />

      {/* Error / context-lost fallbacks */}
      {webglError && (
        <WebGLFallback message={webglError} onRetry={() => window.location.reload()} />
      )}

      {!webglError && contextLost && (
        <WebGLFallback
          message="WebGL graphics context was interrupted. Waiting for GPU recovery or reload to restore the 3D arena."
          onRetry={() => window.location.reload()}
        />
      )}

      {/* UI overlays */}
      {!webglError && !contextLost && viewMode === 'menu' && !settingsOpen && (
        <MainMenu
          onPlay={handlePlay}
          onOpenSettings={() => setSettingsOpen(true)}
          onExit={handleExit}
        />
      )}

      {!webglError && !contextLost && viewMode === 'arena' && (
        <ArenaHud
          settings={settings}
          settingsOpen={settingsOpen}
          activePreset={activePreset}
          lightingPreset={settings.lightingPreset}
          swimState={swimState}
          ballStatus={ballStatus}
          matchStatus={matchStatus}
          onSelectPreset={handleSelectPreset}
          onCycleLighting={handleCycleLighting}
          onResetCamera={handleResetCamera}
          onOpenSettings={() => setSettingsOpen(true)}
          onReturnToMenu={handleReturnToMenu}
          onTouchInput={handleTouchInput}
          onPickupBall={handlePickupBall}
          onStartChargeShot={handleStartChargeShot}
          onReleaseChargeShot={handleReleaseChargeShot}
          onCancelChargeShot={handleCancelChargeShot}
          onPassBall={handlePassBall}
          onDropBall={handleDropBall}
          onStealBall={handleStealBall}
          onSwitchPlayer={handleSwitchPlayer}
          onTogglePause={handleTogglePause}
        />
      )}

      {!webglError && !contextLost && viewMode === 'exited' && (
        <ExitOverlay onReturnToMenu={handleReturnToMenu} onPlay={handlePlay} />
      )}

      {!webglError && !contextLost && viewMode === 'arena' && matchStatus.state === 'MATCH_ENDED' && !settingsOpen && (
        <MatchEndModal
          matchStatus={matchStatus}
          onRestartMatch={handleRestartMatch}
          onReturnToMenu={handleReturnToMenu}
        />
      )}

      {!webglError && !contextLost && settingsOpen && (
        <SettingsModal
          settings={settings}
          onChange={handleSettingsChange}
          onClose={() => setSettingsOpen(false)}
        />
      )}
    </main>
  );
}
