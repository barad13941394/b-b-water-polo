import * as THREE from 'three';
import type { AppViewMode, CameraPresetId, GameSettings } from '../config/SettingsConfig';
import { ResourceRegistry } from './ResourceRegistry';
import { createConfiguredRenderer, detectSoftwareWebGL, getTargetPixelRatio } from './RendererGuard';
import { ArenaScene, type BallHudStatus, type MatchHudStatus } from '../scene/ArenaScene';
import { CameraController } from '../camera/CameraController';
import type { TouchInputState } from '../player/PlayerController';
import type { SwimState } from '../player/SwimmingPhysics';
import type { MatchState } from '../match/MatchFlow';

export interface EngineCallbacks {
  onPresetChanged?: (preset: CameraPresetId) => void;
  onPlayerStateChanged?: (state: SwimState) => void;
  onBallStatusChanged?: (status: BallHudStatus) => void;
  onMatchStatusChanged?: (status: MatchHudStatus) => void;
  onContextLost?: () => void;
  onContextRestored?: () => void;
  onReady?: () => void;
}

export interface PerformanceStatsSnapshot {
  fps: number;
  avgFrameMs: number;
  p99FrameMs: number;
  low1PctFps: number;
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
  quality: GameSettings['quality'];
  isSoftwareGl: boolean;
  jsHeapMB: number | null;
}

declare global {
  interface Window {
    __WATERPOLO_PERF__?: () => PerformanceStatsSnapshot;
  }
}

export class WaterPoloEngine {
  private readonly container: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly registry = new ResourceRegistry();
  private readonly arenaScene: ArenaScene;
  private readonly cameraController: CameraController;
  private readonly clock = new THREE.Clock();
  private readonly isSoftwareGl: boolean;
  private readonly resizeObserver: ResizeObserver;
  private readonly callbacks: EngineCallbacks;

  private frameId = 0;
  private isDisposed = false;
  private isPaused = false;
  private elapsedSeconds = 0;
  private currentSettings: GameSettings;
  private currentMode: AppViewMode = 'menu';

  private pointerDownX = 0;
  private pointerDownY = 0;
  private pointerDownButton = -1;
  private isChargingWithMouse = false;
  private modalInputLocked = false;
  private lastIntroState: MatchState = 'PRE_MATCH';
  private userOverrodeIntroCam = false;
  private readonly frameSamplesMs = new Float32Array(120);
  private frameSampleIndex = 0;
  private frameSampleCount = 0;
  private lastPerfTimestamp = 0;

  private readonly handleContextLost: (event: Event) => void;
  private readonly handleContextRestored: () => void;
  private readonly handleVisibilityChange: () => void;
  private readonly handlePointerDown: (event: PointerEvent) => void;
  private readonly handlePointerUp: (event: PointerEvent) => void;
  private readonly handlePointerCancel: () => void;
  private readonly handleCanvasMouseLeave: () => void;
  private readonly handleWindowBlur: () => void;
  private readonly handleCanvasContextMenu: (event: MouseEvent) => void;
  private readonly handleViewportResize: () => void;

  constructor(
    container: HTMLElement,
    initialSettings: GameSettings,
    callbacks: EngineCallbacks = {},
  ) {
    this.container = container;
    this.currentSettings = { ...initialSettings };
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareWebGL();

    this.renderer = createConfiguredRenderer(container, this.isSoftwareGl, initialSettings.quality);
    this.arenaScene = new ArenaScene(
      this.renderer,
      this.registry,
      this.isSoftwareGl,
      initialSettings,
      callbacks.onPlayerStateChanged,
      callbacks.onBallStatusChanged,
      callbacks.onMatchStatusChanged,
    );

    this.cameraController = new CameraController(
      container,
      this.renderer.domElement,
      this.isSoftwareGl,
      callbacks.onPresetChanged,
    );
    this.cameraController.applyCustomization(initialSettings);
    this.cameraController.setMenuOrbit(true, initialSettings.autoOrbitMenu);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.arenaScene.scene, this.cameraController.camera);
    }

    this.handleContextLost = (event: Event) => {
      event.preventDefault();
      this.stopLoop();
      this.callbacks.onContextLost?.();
    };
    this.handleContextRestored = () => {
      this.callbacks.onContextRestored?.();
      if (!this.isDisposed && !this.isPaused) {
        this.clock.getDelta();
        this.scheduleNextFrame();
      }
    };
    this.handleVisibilityChange = () => {
      this.isPaused = document.hidden;
      if (this.isPaused) {
        this.abortMouseCharge();
        this.stopLoop();
      } else if (!this.isDisposed) {
        this.clock.getDelta();
        this.scheduleNextFrame();
      }
    };

    this.handlePointerDown = (event: PointerEvent) => {
      if (this.modalInputLocked || this.currentMode !== 'arena' || event.pointerType === 'touch') return;
      this.pointerDownX = event.clientX;
      this.pointerDownY = event.clientY;
      this.pointerDownButton = event.button;

      if (event.button === 2) {
        // Hold Right Mouse Button to charge shot power (pause camera pan so charge feels rock-solid)
        if (this.arenaScene.startChargeShot()) {
          this.isChargingWithMouse = true;
          this.cameraController.setPanEnabled(false);
          try {
            this.renderer.domElement.setPointerCapture(event.pointerId);
          } catch {
            // Safe fallback if browser declines pointer capture
          }
        }
      }
    };
    this.handlePointerUp = (event: PointerEvent) => {
      if (this.isChargingWithMouse && event.button === 2) {
        this.isChargingWithMouse = false;
        this.pointerDownButton = -1;
        this.cameraController.setPanEnabled(true);
        try {
          if (this.renderer.domElement.hasPointerCapture(event.pointerId)) {
            this.renderer.domElement.releasePointerCapture(event.pointerId);
          }
        } catch {
          // Ignore capture release errors
        }
        this.arenaScene.releaseChargeShot();
        return;
      }

      if (this.modalInputLocked || this.currentMode !== 'arena' || event.pointerType === 'touch') return;
      if (event.button !== this.pointerDownButton) return;
      const dist = Math.hypot(event.clientX - this.pointerDownX, event.clientY - this.pointerDownY);
      this.pointerDownButton = -1;
      if (dist > 6) return;
      // Left Mouse Button click executes a controlled pass
      if (event.button === 0) {
        this.arenaScene.requestPassBall();
      }
    };
    this.handlePointerCancel = () => {
      this.abortMouseCharge();
    };
    this.handleCanvasMouseLeave = () => {
      if (this.isChargingWithMouse) {
        this.abortMouseCharge();
      }
    };
    this.handleWindowBlur = () => {
      this.abortMouseCharge();
    };
    this.handleCanvasContextMenu = (event: MouseEvent) => {
      if (this.currentMode === 'arena' || this.isChargingWithMouse) {
        event.preventDefault();
      }
    };

    const canvas = this.renderer.domElement;
    canvas.addEventListener('webglcontextlost', this.handleContextLost, false);
    canvas.addEventListener('webglcontextrestored', this.handleContextRestored, false);
    canvas.addEventListener('pointerdown', this.handlePointerDown, false);
    window.addEventListener('pointerup', this.handlePointerUp, false);
    window.addEventListener('pointercancel', this.handlePointerCancel, false);
    canvas.addEventListener('mouseleave', this.handleCanvasMouseLeave, false);
    window.addEventListener('blur', this.handleWindowBlur, false);
    window.addEventListener('contextmenu', this.handleCanvasContextMenu, false);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);

    this.handleViewportResize = () => {
      if (this.isDisposed) return;
      const width = Math.max(1, Math.floor(this.container.clientWidth || window.innerWidth));
      const height = Math.max(1, Math.floor(this.container.clientHeight || window.innerHeight));
      this.cameraController.resize(width, height);
      this.renderer.setPixelRatio(getTargetPixelRatio(this.isSoftwareGl, this.currentSettings.quality));
      this.renderer.setSize(width, height);
    };

    window.addEventListener('resize', this.handleViewportResize, { passive: true });
    window.addEventListener('orientationchange', this.handleViewportResize, { passive: true });
    window.visualViewport?.addEventListener('resize', this.handleViewportResize, { passive: true });

    this.resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const width = Math.max(1, Math.floor(entry.contentRect.width));
      const height = Math.max(1, Math.floor(entry.contentRect.height));
      this.cameraController.resize(width, height);
      this.renderer.setSize(width, height);
    });
    this.resizeObserver.observe(container);

    // Draw first frame immediately and kick off loop
    const firstSnap = this.arenaScene.update(0, 0.016, this.cameraController.camera.position);
    this.cameraController.setFollowTarget(firstSnap.x, firstSnap.z, firstSnap.yaw);
    this.renderer.render(this.arenaScene.scene, this.cameraController.camera);
    window.__WATERPOLO_PERF__ = () => this.getPerformanceStats();
    this.callbacks.onReady?.();

    this.lastPerfTimestamp = performance.now();
    this.clock.start();
    this.tick();
  }

  public getPerformanceStats(): PerformanceStatsSnapshot {
    const count = Math.max(1, this.frameSampleCount);
    const sorted = Array.from(this.frameSamplesMs.subarray(0, count)).sort((a, b) => a - b);
    let sum = 0;
    for (let i = 0; i < sorted.length; i++) sum += sorted[i];
    const avgFrameMs = sum / sorted.length;
    const p99Index = Math.min(sorted.length - 1, Math.floor(sorted.length * 0.99));
    const p99FrameMs = sorted[p99Index] ?? avgFrameMs;
    const fps = avgFrameMs > 0 ? Math.min(240, 1000 / avgFrameMs) : 0;
    const low1PctFps = p99FrameMs > 0 ? Math.min(240, 1000 / p99FrameMs) : 0;
    const mem = (performance as unknown as { memory?: { usedJSHeapSize?: number } }).memory;
    const jsHeapMB =
      mem && typeof mem.usedJSHeapSize === 'number'
        ? Math.round((mem.usedJSHeapSize / (1024 * 1024)) * 10) / 10
        : null;

    return {
      fps: Math.round(fps * 10) / 10,
      avgFrameMs: Math.round(avgFrameMs * 100) / 100,
      p99FrameMs: Math.round(p99FrameMs * 100) / 100,
      low1PctFps: Math.round(low1PctFps * 10) / 10,
      drawCalls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
      geometries: this.renderer.info.memory.geometries,
      textures: this.renderer.info.memory.textures,
      quality: this.currentSettings.quality,
      isSoftwareGl: this.isSoftwareGl,
      jsHeapMB,
    };
  }

  private abortMouseCharge(): void {
    if (!this.isChargingWithMouse) return;
    this.isChargingWithMouse = false;
    this.pointerDownButton = -1;
    this.cameraController.setPanEnabled(true);
    this.arenaScene.cancelChargeShot();
  }

  public setMode(mode: AppViewMode): void {
    if (mode !== 'arena') {
      this.abortMouseCharge();
    }
    this.currentMode = mode;
    const isMenu = mode === 'menu';
    this.cameraController.setMenuOrbit(isMenu, this.currentSettings.autoOrbitMenu);
    if (mode === 'arena') {
      this.userOverrodeIntroCam = false;
      this.lastIntroState = 'PRE_MATCH';
      this.arenaScene.startMatchOpening();
    } else {
      this.cameraController.clearIntroShot();
      this.arenaScene.resetToMenu();
    }
  }

  public restartMatch(): void {
    this.abortMouseCharge();
    this.currentMode = 'arena';
    this.cameraController.setMenuOrbit(false, this.currentSettings.autoOrbitMenu);
    this.userOverrodeIntroCam = false;
    this.lastIntroState = 'PRE_MATCH';
    this.arenaScene.restartMatch();
  }

  public toggleMatchPause(): MatchState {
    return this.arenaScene.toggleMatchPause();
  }

  public setTouchInput(input: TouchInputState): void {
    this.arenaScene.setTouchInput(input);
  }

  public requestPickupBall(): void {
    this.arenaScene.requestPickupBall();
  }

  public startChargeShot(): void {
    this.arenaScene.startChargeShot();
  }

  public releaseChargeShot(): void {
    this.arenaScene.releaseChargeShot();
  }

  public cancelChargeShot(): void {
    this.arenaScene.cancelChargeShot();
  }

  public requestShootBall(): void {
    this.arenaScene.requestShootBall();
  }

  public requestPassBall(): void {
    this.arenaScene.requestPassBall();
  }

  public requestDropBall(): void {
    this.abortMouseCharge();
    this.arenaScene.requestDropBall();
  }

  public requestStealBall(): boolean {
    return this.arenaScene.requestStealBall();
  }

  public switchPlayer(): boolean {
    return this.arenaScene.switchPlayer();
  }

  public setModalInputLocked(locked: boolean): void {
    this.modalInputLocked = locked;
    if (locked) {
      this.abortMouseCharge();
    }
    this.arenaScene.setModalInputLocked(locked);
    this.cameraController.setInputEnabled(!locked);
  }

  public applySettings(settings: GameSettings): void {
    const qualityChanged = settings.quality !== this.currentSettings.quality;
    this.currentSettings = { ...settings };

    this.arenaScene.applySettings(settings, this.renderer);
    this.cameraController.applyCustomization(settings);
    this.cameraController.setMenuOrbit(this.currentMode === 'menu', settings.autoOrbitMenu);

    if (qualityChanged) {
      this.renderer.setPixelRatio(getTargetPixelRatio(this.isSoftwareGl, settings.quality));
      this.renderer.shadowMap.enabled = !this.isSoftwareGl && settings.quality !== 'low';
      this.renderer.shadowMap.needsUpdate = true;
    }
  }

  public setCameraPreset(presetId: CameraPresetId, instant = false): void {
    this.userOverrodeIntroCam = true;
    this.cameraController.goToPreset(presetId, instant);
  }

  public resetCamera(): void {
    this.userOverrodeIntroCam = true;
    this.cameraController.goToPreset('overview', false);
  }

  private stopLoop(): void {
    if (this.frameId) {
      cancelAnimationFrame(this.frameId);
      window.clearTimeout(this.frameId);
      this.frameId = 0;
    }
  }

  /**
   * Software-WebGL fenceSync pacing prevents main-thread starvation on GPU-less devices.
   */
  private afterSoftwareDraw(callback: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(callback, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.isDisposed || this.isPaused) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const status = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
      if (status === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(callback, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private scheduleNextFrame(): void {
    if (this.isDisposed || this.isPaused) return;
    if (this.isSoftwareGl) {
      this.afterSoftwareDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  }

  private readonly tick = (): void => {
    if (this.isDisposed || this.isPaused) return;
    const nowPerf = performance.now();
    if (this.lastPerfTimestamp > 0) {
      const elapsedMs = Math.min(250, Math.max(0.5, nowPerf - this.lastPerfTimestamp));
      this.frameSamplesMs[this.frameSampleIndex] = elapsedMs;
      this.frameSampleIndex = (this.frameSampleIndex + 1) % this.frameSamplesMs.length;
      if (this.frameSampleCount < this.frameSamplesMs.length) {
        this.frameSampleCount += 1;
      }
    }
    this.lastPerfTimestamp = nowPerf;

    const rawDelta = this.clock.getDelta();
    const delta = Math.min(rawDelta, 0.05);
    this.elapsedSeconds += delta;

    const playerSnap = this.arenaScene.update(
      this.elapsedSeconds,
      delta,
      this.cameraController.camera.position,
    );
    this.cameraController.setFollowTarget(playerSnap.x, playerSnap.z, playerSnap.yaw);

    // Broadcast-style opening, goal-celebration, and full-time camera choreography
    if (this.currentMode === 'arena' && !this.userOverrodeIntroCam) {
      const mSnap = this.arenaScene.getMatchFlowSnapshot();
      if (mSnap.state !== this.lastIntroState) {
        this.lastIntroState = mSnap.state;
        if (mSnap.state === 'COACHES_ENTERING') {
          this.cameraController.setIntroShot(16.5, 8.6, 14.8, 0.0, 0.4, -3.2, 50);
        } else if (mSnap.state === 'TEAMS_ENTERING') {
          this.cameraController.setIntroShot(0.0, 7.4, 16.0, 0.0, 0.1, 0.0, 52);
        } else if (mSnap.state === 'POSITIONING') {
          this.cameraController.setIntroShot(-16.8, 4.9, 12.2, 1.5, 0.1, 0.0, 52);
        } else if (mSnap.state === 'WAITING_FOR_WHISTLE') {
          this.cameraController.setIntroShot(5.8, 2.9, 14.2, 0.0, 0.72, 4.4, 50);
        } else if (mSnap.state === 'KICKOFF') {
          this.cameraController.setIntroShot(0.0, 5.8, 12.8, 0.0, 0.15, 0.0, 52);
        } else if (mSnap.state === 'BALL_CONTEST') {
          this.cameraController.clearIntroShot();
          this.cameraController.goToPreset('follow', false);
        } else if (mSnap.state === 'GOAL_SCORED' && mSnap.lastScoringTeam) {
          this.cameraController.setGoalCelebrationShot(mSnap.lastScoringTeam);
        } else if (mSnap.state === 'MATCH_ENDED') {
          this.abortMouseCharge();
          this.cameraController.setIntroShot(0.0, 9.2, 16.8, 0.0, 0.1, 0.0, 50);
        }
      }
    }

    this.cameraController.update(delta);
    this.renderer.render(this.arenaScene.scene, this.cameraController.camera);

    this.scheduleNextFrame();
  };

  public dispose(): void {
    if (this.isDisposed) return;
    this.isDisposed = true;
    this.stopLoop();
    delete window.__WATERPOLO_PERF__;

    this.resizeObserver.disconnect();
    window.removeEventListener('resize', this.handleViewportResize);
    window.removeEventListener('orientationchange', this.handleViewportResize);
    window.visualViewport?.removeEventListener('resize', this.handleViewportResize);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);

    const canvas = this.renderer.domElement;
    canvas.removeEventListener('webglcontextlost', this.handleContextLost);
    canvas.removeEventListener('webglcontextrestored', this.handleContextRestored);
    canvas.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointercancel', this.handlePointerCancel);
    canvas.removeEventListener('mouseleave', this.handleCanvasMouseLeave);
    window.removeEventListener('blur', this.handleWindowBlur);
    window.removeEventListener('contextmenu', this.handleCanvasContextMenu);

    this.arenaScene.dispose();
    this.cameraController.dispose();
    this.registry.disposeAll();
    this.renderer.dispose();

    if (canvas.parentElement === this.container) {
      this.container.removeChild(canvas);
    }
  }
}
