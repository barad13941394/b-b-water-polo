import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { CameraPresetId, GameSettings } from '../config/SettingsConfig';

export interface CameraPresetSpec {
  id: CameraPresetId;
  label: string;
  position: [number, number, number];
  target: [number, number, number];
  fov: number;
}

export interface CameraCustomizationConfig {
  sensitivity: number;
  distance: number;
  height: number;
  smoothing: number;
  invertX: boolean;
  invertY: boolean;
  autoFollow: boolean;
}

/**
 * Calibrated interior camera presets positioned cleanly inside the 60m x 46m enclosed stadium
 * framing the official 25.0m x 20.0m World Aquatics pool cleanly without clipping walls or roof.
 */
export const CAMERA_PRESETS: Record<CameraPresetId, CameraPresetSpec> = {
  follow: {
    id: 'follow',
    label: 'Follow',
    position: [-7.5, 2.9, 2.6],
    target: [-2.4, 0.15, 0.0],
    fov: 50,
  },
  overview: {
    id: 'overview',
    label: 'Overview',
    position: [19.8, 9.2, 14.8],
    target: [-0.8, -0.4, 0.0],
    fov: 50,
  },
  broadcast: {
    id: 'broadcast',
    label: 'Broadcast',
    position: [0.0, 8.0, 16.4],
    target: [0.0, -0.4, -0.8],
    fov: 52,
  },
  goal: {
    id: 'goal',
    label: 'Goal End',
    position: [-18.2, 2.3, 0.0],
    target: [10.5, 0.45, 0.0],
    fov: 54,
  },
  topdown: {
    id: 'topdown',
    label: 'Overhead',
    position: [0.0, 12.6, 1.2],
    target: [0.0, -1.2, 0.0],
    fov: 82,
  },
  poolside: {
    id: 'poolside',
    label: 'Poolside',
    position: [-12.8, 1.55, 10.6],
    target: [5.0, 0.15, -2.0],
    fov: 50,
  },
};

export const CAMERA_PRESET_LIST: CameraPresetSpec[] = [
  CAMERA_PRESETS.follow,
  CAMERA_PRESETS.overview,
  CAMERA_PRESETS.broadcast,
  CAMERA_PRESETS.goal,
  CAMERA_PRESETS.topdown,
  CAMERA_PRESETS.poolside,
];

// Reusable math scratchpad (zero GC in render loop)
const _desiredPos = new THREE.Vector3();
const _desiredTarget = new THREE.Vector3();
const _offsetScratch = new THREE.Vector3();

type OrbitControlsWithInternalRotate = OrbitControls & {
  _rotateLeft?: (angle: number) => void;
  _rotateUp?: (angle: number) => void;
};

export class CameraController {
  public readonly camera: THREE.PerspectiveCamera;
  public readonly controls: OrbitControls;
  private activePreset: CameraPresetId = 'overview';
  private isTransitioning = false;
  private menuOrbitActive = true;
  private menuOrbitEnabled = true;
  private orbitAngle = 0.62;
  private followX = -2.4;
  private followZ = 0.0;
  private followYaw = Math.PI / 2;
  private prevTargetX = -2.4;
  private prevTargetZ = 0.0;
  private hasPrevFollowTarget = false;
  private followUserDragging = false;
  private introActive = false;
  private readonly introDesiredPos = new THREE.Vector3(16.5, 8.6, 14.8);
  private readonly introDesiredTarget = new THREE.Vector3(0, 0.4, -3.2);
  private introDesiredFov = 50;
  private readonly isSoftwareGl: boolean;
  private readonly onPresetChanged?: (id: CameraPresetId) => void;

  private config: CameraCustomizationConfig = {
    sensitivity: 1.0,
    distance: 5.2,
    height: 2.7,
    smoothing: 3.8,
    invertX: false,
    invertY: false,
    autoFollow: true,
  };

  constructor(
    container: HTMLElement,
    domElement: HTMLCanvasElement,
    isSoftwareGl: boolean,
    onPresetChanged?: (id: CameraPresetId) => void,
  ) {
    this.isSoftwareGl = isSoftwareGl;
    this.onPresetChanged = onPresetChanged;

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    const initial = CAMERA_PRESETS.overview;
    const aspect = width / Math.max(1, height);

    this.camera = new THREE.PerspectiveCamera(this.getResponsiveFov(initial.fov, aspect), aspect, 0.2, 160);
    this.camera.position.set(...initial.position);

    this.controls = new OrbitControls(this.camera, domElement);
    this.controls.target.set(...initial.target);
    this.controls.enableDamping = !isSoftwareGl;
    this.controls.dampingFactor = 0.06;
    this.controls.enablePan = true;
    this.controls.screenSpacePanning = false;
    this.controls.minDistance = 3.2;
    this.controls.maxDistance = 28.0;
    this.controls.minPolarAngle = 0.14;
    this.controls.maxPolarAngle = Math.PI * 0.485;

    this.controls.touches = {
      ONE: THREE.TOUCH.ROTATE,
      TWO: THREE.TOUCH.DOLLY_PAN,
    };

    // Wrap OrbitControls internal rotation hooks for true per-axis X/Y inversion on mouse & touch
    const internalControls = this.controls as OrbitControlsWithInternalRotate;
    if (typeof internalControls._rotateLeft === 'function') {
      const origLeft = internalControls._rotateLeft.bind(this.controls);
      internalControls._rotateLeft = (angle: number) => {
        origLeft(this.config.invertX ? -angle : angle);
      };
    }
    if (typeof internalControls._rotateUp === 'function') {
      const origUp = internalControls._rotateUp.bind(this.controls);
      internalControls._rotateUp = (angle: number) => {
        origUp(this.config.invertY ? -angle : angle);
      };
    }

    this.controls.addEventListener('start', () => {
      this.isTransitioning = false;
      this.introActive = false;
      this.followUserDragging = true;
    });
    this.controls.addEventListener('end', () => {
      this.followUserDragging = false;
    });

    this.controls.update();
  }

  private getResponsiveFov(baseFov: number, aspect = this.camera.aspect): number {
    if (aspect >= 1.25) return baseFov;
    const boost = THREE.MathUtils.clamp((1.25 - aspect) * 18, 0, 15);
    return Math.min(92, baseFov + boost);
  }

  public setFollowTarget(x: number, z: number, yaw: number): void {
    this.followX = x;
    this.followZ = z;
    this.followYaw = yaw;
  }

  public setMenuOrbit(active: boolean, enabledBySetting: boolean): void {
    this.menuOrbitActive = active;
    this.menuOrbitEnabled = enabledBySetting;
    if (active) {
      this.isTransitioning = false;
    }
  }

  public setSensitivity(sensitivity: number): void {
    const s = THREE.MathUtils.clamp(sensitivity, 0.4, 1.8);
    this.config.sensitivity = s;
    this.controls.rotateSpeed = 0.65 * s;
    this.controls.zoomSpeed = 0.85 * s;
    this.controls.panSpeed = 0.75 * s;
  }

  public applyCustomization(
    settings: Pick<
      GameSettings,
      | 'cameraSensitivity'
      | 'cameraDistance'
      | 'cameraHeight'
      | 'cameraSmoothing'
      | 'cameraInvertX'
      | 'cameraInvertY'
      | 'cameraAutoFollow'
    >,
  ): void {
    this.setSensitivity(settings.cameraSensitivity);
    this.config.distance = THREE.MathUtils.clamp(settings.cameraDistance, 3.5, 9.0);
    this.config.height = THREE.MathUtils.clamp(settings.cameraHeight, 1.6, 5.5);
    this.config.smoothing = THREE.MathUtils.clamp(settings.cameraSmoothing, 1.5, 8.0);
    this.config.invertX = Boolean(settings.cameraInvertX);
    this.config.invertY = Boolean(settings.cameraInvertY);
    this.config.autoFollow = Boolean(settings.cameraAutoFollow);
  }

  public getCustomization(): Readonly<CameraCustomizationConfig> {
    return this.config;
  }

  public setPanEnabled(enabled: boolean): void {
    this.controls.enablePan = enabled;
  }

  public setInputEnabled(enabled: boolean): void {
    this.controls.enabled = enabled;
  }

  public setIntroShot(
    px: number,
    py: number,
    pz: number,
    tx: number,
    ty: number,
    tz: number,
    fov = 50,
  ): void {
    this.introActive = true;
    this.isTransitioning = false;
    this.introDesiredPos.set(px, py, pz);
    this.introDesiredTarget.set(tx, ty, tz);
    this.introDesiredFov = fov;
  }

  public setGoalCelebrationShot(scoringTeam: 'home' | 'away'): void {
    const goalX = scoringTeam === 'home' ? 12.5 : -12.5;
    const camX = scoringTeam === 'home' ? 6.2 : -6.2;
    this.setIntroShot(camX, 4.2, 8.8, goalX * 0.72, 0.35, 0.0, 52);
  }

  public clearIntroShot(): void {
    this.introActive = false;
  }

  public goToPreset(id: CameraPresetId, instant = false): void {
    const spec = CAMERA_PRESETS[id];
    if (!spec) return;
    this.introActive = false;
    this.activePreset = id;
    this.hasPrevFollowTarget = false;
    this.onPresetChanged?.(id);

    if (instant) {
      this.camera.position.set(...spec.position);
      this.controls.target.set(...spec.target);
      this.camera.fov = this.getResponsiveFov(spec.fov);
      this.camera.updateProjectionMatrix();
      this.controls.update();
      this.isTransitioning = false;
    } else {
      this.isTransitioning = true;
    }
  }

  public getActivePreset(): CameraPresetId {
    return this.activePreset;
  }

  public resize(width: number, height: number): void {
    if (width <= 0 || height <= 0) return;
    this.camera.aspect = width / height;
    const baseFov = this.introActive ? this.introDesiredFov : CAMERA_PRESETS[this.activePreset].fov;
    this.camera.fov = this.getResponsiveFov(baseFov);
    this.camera.updateProjectionMatrix();
  }

  public update(deltaSeconds: number): void {
    const dt = Math.min(deltaSeconds, 0.05);

    if (this.menuOrbitActive && this.menuOrbitEnabled) {
      this.orbitAngle += dt * 0.095;
      const radiusX = 21.5;
      const radiusZ = 15.8;
      _desiredPos.set(
        Math.cos(this.orbitAngle) * radiusX * 0.92,
        8.4 + Math.sin(this.orbitAngle * 0.8) * 1.0,
        Math.sin(this.orbitAngle) * radiusZ * 0.88,
      );
      _desiredTarget.set(-2.0, -0.45, 0.0);

      const dampLambda = this.isSoftwareGl ? 6.0 : 2.8;
      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, _desiredPos.x, dampLambda, dt);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, _desiredPos.y, dampLambda, dt);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, _desiredPos.z, dampLambda, dt);
      this.controls.target.x = THREE.MathUtils.damp(this.controls.target.x, _desiredTarget.x, dampLambda, dt);
      this.controls.target.y = THREE.MathUtils.damp(this.controls.target.y, _desiredTarget.y, dampLambda, dt);
      this.controls.target.z = THREE.MathUtils.damp(this.controls.target.z, _desiredTarget.z, dampLambda, dt);

      const targetFov = this.getResponsiveFov(50);
      if (Math.abs(this.camera.fov - targetFov) > 0.05) {
        this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, dampLambda, dt);
        this.camera.updateProjectionMatrix();
      }
      this.controls.update();
      return;
    }

    if (this.introActive) {
      const lambda = this.isSoftwareGl ? 6.0 : 2.35;
      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, this.introDesiredPos.x, lambda, dt);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, this.introDesiredPos.y, lambda, dt);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, this.introDesiredPos.z, lambda, dt);
      this.controls.target.x = THREE.MathUtils.damp(this.controls.target.x, this.introDesiredTarget.x, lambda, dt);
      this.controls.target.y = THREE.MathUtils.damp(this.controls.target.y, this.introDesiredTarget.y, lambda, dt);
      this.controls.target.z = THREE.MathUtils.damp(this.controls.target.z, this.introDesiredTarget.z, lambda, dt);

      const targetFov = this.getResponsiveFov(this.introDesiredFov);
      if (Math.abs(this.camera.fov - targetFov) > 0.05) {
        this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, lambda, dt);
        this.camera.updateProjectionMatrix();
      }
      this.controls.update();
      return;
    }

    if (this.activePreset === 'follow') {
      const backDist = this.config.distance;
      const height = this.config.height;
      const lambda = this.isSoftwareGl ? Math.max(4.5, this.config.smoothing) : this.config.smoothing;

      _desiredTarget.set(
        this.followX + (this.config.autoFollow ? Math.sin(this.followYaw) * 0.65 : 0),
        0.25,
        this.followZ + (this.config.autoFollow ? Math.cos(this.followYaw) * 0.65 : 0),
      );

      const prevTx = this.controls.target.x;
      const prevTz = this.controls.target.z;

      this.controls.target.x = THREE.MathUtils.damp(this.controls.target.x, _desiredTarget.x, lambda, dt);
      this.controls.target.y = THREE.MathUtils.damp(this.controls.target.y, _desiredTarget.y, lambda, dt);
      this.controls.target.z = THREE.MathUtils.damp(this.controls.target.z, _desiredTarget.z, lambda, dt);

      if (!this.followUserDragging) {
        if (this.config.autoFollow) {
          _desiredPos.set(
            this.followX - Math.sin(this.followYaw) * backDist,
            height,
            this.followZ - Math.cos(this.followYaw) * backDist,
          );
          _desiredPos.x = THREE.MathUtils.clamp(_desiredPos.x, -26.8, 26.8);
          _desiredPos.z = THREE.MathUtils.clamp(_desiredPos.z, -19.8, 19.8);
          _desiredPos.y = THREE.MathUtils.clamp(_desiredPos.y, 0.85, 13.4);
          this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, _desiredPos.x, lambda * 0.72, dt);
          this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, _desiredPos.y, lambda * 0.72, dt);
          this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, _desiredPos.z, lambda * 0.72, dt);
        } else {
          // Manual-orbit follow: translate camera smoothly with the athlete while preserving user's chosen azimuth
          if (this.hasPrevFollowTarget) {
            this.camera.position.x += this.controls.target.x - prevTx;
            this.camera.position.z += this.controls.target.z - prevTz;
          }
          _offsetScratch.subVectors(this.camera.position, this.controls.target);
          const horizLen = Math.hypot(_offsetScratch.x, _offsetScratch.z);
          if (horizLen > 0.1) {
            const targetScale = backDist / horizLen;
            _desiredPos.set(
              this.controls.target.x + THREE.MathUtils.damp(_offsetScratch.x, _offsetScratch.x * targetScale, lambda * 0.65, dt),
              THREE.MathUtils.damp(this.camera.position.y, height, lambda * 0.65, dt),
              this.controls.target.z + THREE.MathUtils.damp(_offsetScratch.z, _offsetScratch.z * targetScale, lambda * 0.65, dt),
            );
            this.camera.position.copy(_desiredPos);
          }
          this.prevTargetX = this.controls.target.x;
          this.prevTargetZ = this.controls.target.z;
          this.hasPrevFollowTarget = true;
        }
      }

      const targetFov = this.getResponsiveFov(50);
      if (Math.abs(this.camera.fov - targetFov) > 0.05) {
        this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, lambda, dt);
        this.camera.updateProjectionMatrix();
      }
      this.controls.update();
      this.camera.position.x = THREE.MathUtils.clamp(this.camera.position.x, -27.5, 27.5);
      this.camera.position.z = THREE.MathUtils.clamp(this.camera.position.z, -20.5, 20.5);
      this.camera.position.y = THREE.MathUtils.clamp(this.camera.position.y, 0.85, 13.4);
      return;
    }

    if (this.isTransitioning) {
      const spec = CAMERA_PRESETS[this.activePreset];
      _desiredPos.set(...spec.position);
      _desiredTarget.set(...spec.target);
      const lambda = 4.6;

      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, _desiredPos.x, lambda, dt);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, _desiredPos.y, lambda, dt);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, _desiredPos.z, lambda, dt);
      this.controls.target.x = THREE.MathUtils.damp(this.controls.target.x, _desiredTarget.x, lambda, dt);
      this.controls.target.y = THREE.MathUtils.damp(this.controls.target.y, _desiredTarget.y, lambda, dt);
      this.controls.target.z = THREE.MathUtils.damp(this.controls.target.z, _desiredTarget.z, lambda, dt);

      const targetFov = this.getResponsiveFov(spec.fov);
      if (Math.abs(this.camera.fov - targetFov) > 0.05) {
        this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, lambda, dt);
        this.camera.updateProjectionMatrix();
      }

      if (
        this.camera.position.distanceToSquared(_desiredPos) < 0.01 &&
        this.controls.target.distanceToSquared(_desiredTarget) < 0.01
      ) {
        this.camera.position.copy(_desiredPos);
        this.controls.target.copy(_desiredTarget);
        this.camera.fov = targetFov;
        this.camera.updateProjectionMatrix();
        this.isTransitioning = false;
      }
    }

    this.controls.update();

    this.camera.position.x = THREE.MathUtils.clamp(this.camera.position.x, -27.5, 27.5);
    this.camera.position.z = THREE.MathUtils.clamp(this.camera.position.z, -20.5, 20.5);
    this.camera.position.y = THREE.MathUtils.clamp(this.camera.position.y, 0.85, 13.4);
  }

  public dispose(): void {
    this.controls.dispose();
  }
}
