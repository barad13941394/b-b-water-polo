import * as THREE from 'three';
import type { ResourceRegistry } from '../core/ResourceRegistry';
import { createPlayerModel, type PlayerModelInstance } from './PlayerModel';
import { SharedPlayerAssets } from './SharedPlayerAssets';
import { SwimmingPhysics, type SwimInput, type SwimPhysicsSnapshot, type SwimState } from './SwimmingPhysics';
import { PlayerAnimation, type BallPoseInput } from './PlayerAnimation';
import { WaterInteraction } from './WaterInteraction';

export interface PlayerBallActionCallbacks {
  onPickupRequest?: () => void;
  onDropRequest?: () => void;
  onStealRequest?: () => void;
  onSwitchPlayerRequest?: () => void;
}

export interface TouchInputState {
  forward: number;
  turn: number;
  tread: boolean;
  sprint?: boolean;
}

const _forwardVec = new THREE.Vector3();

/**
 * Coordinates the procedural 3D water polo athlete (#7 DR), keyboard/touch controls,
 * swimming physics, continuous procedural animation, and water interaction ripples.
 */
export class PlayerController {
  public readonly group = new THREE.Group();
  private readonly model: PlayerModelInstance;
  private readonly physics = new SwimmingPhysics();
  private readonly animation = new PlayerAnimation();
  private readonly waterInteraction: WaterInteraction;

  private controlsEnabled = false;
  private modalInputLocked = false;
  private lastWaveY = 0;
  private readonly keys = {
    forward: false,
    backward: false,
    left: false,
    right: false,
    tread: false,
    sprint: false,
  };
  private touchInput: TouchInputState = { forward: 0, turn: 0, tread: false, sprint: false };
  private autopilotInput: SwimInput | null = null;
  private readonly combinedInput: SwimInput = { forward: 0, turn: 0, tread: false, sprint: false };
  private readonly userInputScratch: SwimInput = { forward: 0, turn: 0, tread: false, sprint: false };

  private readonly onKeyDownBound: (e: KeyboardEvent) => void;
  private readonly onKeyUpBound: (e: KeyboardEvent) => void;
  private readonly onBlurBound: () => void;

  private readonly onStateChanged?: (state: SwimState) => void;
  private readonly ballActions?: PlayerBallActionCallbacks;
  private lastReportedState: SwimState = 'treading';

  constructor(
    registry: ResourceRegistry,
    maxAnisotropy: number,
    onStateChanged?: (state: SwimState) => void,
    ballActions?: PlayerBallActionCallbacks,
    sharedAssets?: SharedPlayerAssets,
  ) {
    this.group.name = 'WaterPoloPlayerSystem';
    this.onStateChanged = onStateChanged;
    this.ballActions = ballActions;

    this.model = createPlayerModel(registry, maxAnisotropy, {
      sharedAssets,
      team: 'home',
      capNumber: 7,
      isGoalkeeper: false,
      label: 'HumanWaterPoloPlayer_home_7',
    });
    this.waterInteraction = new WaterInteraction(registry, sharedAssets, 10);

    this.group.add(this.model.group);
    this.group.add(this.waterInteraction.group);

    this.onKeyDownBound = (event: KeyboardEvent) => this.handleKey(event, true);
    this.onKeyUpBound = (event: KeyboardEvent) => this.handleKey(event, false);
    this.onBlurBound = () => this.clearAllInputs();

    window.addEventListener('keydown', this.onKeyDownBound);
    window.addEventListener('keyup', this.onKeyUpBound);
    window.addEventListener('blur', this.onBlurBound);
  }

  private handleKey(event: KeyboardEvent, isDown: boolean): void {
    if (
      event.target instanceof HTMLInputElement ||
      event.target instanceof HTMLTextAreaElement ||
      event.target instanceof HTMLSelectElement
    ) {
      return;
    }

    if (this.modalInputLocked) {
      if (!isDown) {
        this.clearKeyboardInputs();
      }
      return;
    }

    switch (event.code) {
      case 'KeyW':
      case 'ArrowUp':
        this.keys.forward = isDown;
        break;
      case 'KeyS':
      case 'ArrowDown':
        this.keys.backward = isDown;
        break;
      case 'KeyA':
      case 'ArrowLeft':
        this.keys.left = isDown;
        break;
      case 'KeyD':
      case 'ArrowRight':
        this.keys.right = isDown;
        break;
      case 'ShiftLeft':
      case 'ShiftRight':
        this.keys.sprint = isDown;
        break;
      case 'Space':
        if (this.controlsEnabled) {
          event.preventDefault();
        }
        this.keys.tread = isDown;
        break;
      case 'KeyE':
        if (isDown && !event.repeat && this.controlsEnabled) {
          this.ballActions?.onPickupRequest?.();
        }
        break;
      case 'KeyR':
        if (isDown && !event.repeat && this.controlsEnabled) {
          this.ballActions?.onDropRequest?.();
        }
        break;
      case 'KeyF':
        if (isDown && !event.repeat && this.controlsEnabled) {
          this.ballActions?.onStealRequest?.();
        }
        break;
      case 'KeyQ':
      case 'Tab':
        if (isDown && !event.repeat && this.controlsEnabled) {
          if (event.code === 'Tab') event.preventDefault();
          this.ballActions?.onSwitchPlayerRequest?.();
        }
        break;
      default:
        break;
    }
  }

  private clearKeyboardInputs(): void {
    this.keys.forward = false;
    this.keys.backward = false;
    this.keys.left = false;
    this.keys.right = false;
    this.keys.tread = false;
    this.keys.sprint = false;
  }

  public setModalInputLocked(locked: boolean): void {
    this.modalInputLocked = locked;
    if (locked) {
      this.clearAllInputs();
    }
  }

  public setControlsEnabled(enabled: boolean): void {
    this.controlsEnabled = enabled;
    if (!enabled) {
      this.clearAllInputs();
    }
  }

  public setTouchInput(input: TouchInputState): void {
    this.touchInput.forward = THREE.MathUtils.clamp(input.forward, -1, 1);
    this.touchInput.turn = THREE.MathUtils.clamp(input.turn, -1, 1);
    this.touchInput.tread = Boolean(input.tread);
    this.touchInput.sprint = Boolean(input.sprint);
  }

  public setAutopilotInput(input: SwimInput | null): void {
    this.autopilotInput = input;
  }

  public clearAllInputs(): void {
    this.clearKeyboardInputs();
    this.touchInput.forward = 0;
    this.touchInput.turn = 0;
    this.touchInput.tread = false;
    this.touchInput.sprint = false;
  }

  public getUserSwimInput(out: SwimInput = this.userInputScratch): SwimInput {
    if (!this.controlsEnabled || this.modalInputLocked) {
      out.forward = 0;
      out.turn = 0;
      out.tread = true;
      out.sprint = false;
      return out;
    }
    const keyFwd = (this.keys.forward ? 1 : 0) - (this.keys.backward ? 1 : 0);
    const keyTurn = (this.keys.left ? 1 : 0) - (this.keys.right ? 1 : 0);

    out.forward = THREE.MathUtils.clamp(keyFwd + this.touchInput.forward, -1, 1);
    out.turn = THREE.MathUtils.clamp(keyTurn + this.touchInput.turn, -1, 1);
    out.tread = this.keys.tread || this.touchInput.tread;
    out.sprint = this.keys.sprint || Boolean(this.touchInput.sprint);
    return out;
  }

  public hasRecoveryCancelInput(): boolean {
    return this.keys.backward || this.keys.tread || this.touchInput.tread || this.touchInput.forward < -0.25;
  }

  public emitStealSplash(intensity: number): void {
    const snap = this.physics.getSnapshot();
    this.waterInteraction.emitBurst(snap.x, snap.z, this.lastWaveY, intensity);
  }

  public applyStealImpulse(targetSpeed: number): void {
    this.physics.applyVelocityImpulse(targetSpeed);
  }

  public update(
    deltaSeconds: number,
    elapsedSeconds: number,
    getWaveHeightAt: (x: number, z: number) => number,
    ballPose?: BallPoseInput,
    overrideStateReport = true,
  ): SwimPhysicsSnapshot {
    if (this.autopilotInput) {
      this.combinedInput.forward = THREE.MathUtils.clamp(this.autopilotInput.forward, -1, 1);
      this.combinedInput.turn = THREE.MathUtils.clamp(this.autopilotInput.turn, -1, 1);
      this.combinedInput.tread = this.autopilotInput.tread;
      this.combinedInput.sprint = Boolean(this.autopilotInput.sprint);
    } else if (this.controlsEnabled && !this.modalInputLocked) {
      this.getUserSwimInput(this.combinedInput);
    } else {
      // On Main Menu or locked: stay calmly treading water
      this.combinedInput.forward = 0;
      this.combinedInput.turn = 0;
      this.combinedInput.tread = true;
      this.combinedInput.sprint = false;
    }

    const snap = this.physics.update(deltaSeconds, this.combinedInput);
    const waveY = getWaveHeightAt(snap.x, snap.z);
    this.lastWaveY = waveY;

    this.animation.update(this.model.joints, snap, waveY, deltaSeconds, ballPose);
    this.waterInteraction.update(snap, waveY, elapsedSeconds, deltaSeconds);

    if (overrideStateReport && snap.state !== this.lastReportedState) {
      this.lastReportedState = snap.state;
      this.onStateChanged?.(snap.state);
    }

    return snap;
  }

  public applyOffset(dx: number, dz: number): void {
    this.physics.applyExternalOffset(dx, dz);
    this.model.joints.root.position.x = this.physics.getSnapshot().x;
    this.model.joints.root.position.z = this.physics.getSnapshot().z;
  }

  public getSnapshot(): SwimPhysicsSnapshot {
    return this.physics.getSnapshot();
  }

  public getRightHandSocket(): THREE.Group {
    return this.model.joints.rightHandSocket;
  }

  public setDetailLOD(highDetail: boolean): void {
    this.model.setDetailLOD(highDetail);
  }

  public resetToHome(x = -2.4, z = 0.0, yaw = Math.PI / 2): void {
    this.clearAllInputs();
    this.autopilotInput = null;
    this.physics.reset(x, z, yaw);
    this.model.joints.root.position.set(x, this.lastWaveY, z);
    this.model.joints.root.rotation.set(0, yaw, 0);
  }

  public getForwardVector(target = _forwardVec): THREE.Vector3 {
    const yaw = this.physics.getSnapshot().yaw;
    return target.set(Math.sin(yaw), 0, Math.cos(yaw));
  }

  public dispose(): void {
    window.removeEventListener('keydown', this.onKeyDownBound);
    window.removeEventListener('keyup', this.onKeyUpBound);
    window.removeEventListener('blur', this.onBlurBound);
  }
}
