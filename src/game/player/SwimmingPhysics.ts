import * as THREE from 'three';
import { ARENA_CONFIG } from '../config/ArenaConfig';

export type SwimState = 'idle' | 'treading' | 'swimming' | 'turning';

export interface SwimInput {
  /** -1 (backward) to +1 (forward) */
  forward: number;
  /** -1 (turn right) to +1 (turn left) */
  turn: number;
  /** Momentary/active request to return smoothly to treading water */
  tread: boolean;
  /** Optional sprint effort when swimming forward */
  sprint?: boolean;
}

export interface SwimPhysicsSnapshot {
  x: number;
  z: number;
  yaw: number;
  vx: number;
  vz: number;
  speed: number;
  forwardSpeed: number;
  angularVelocity: number;
  state: SwimState;
  disturbance: number;
  /** Target body pitch (0 = upright treading, ~1.28 rad = horizontal swimming) */
  bodyPitch: number;
  /** Subtle banking roll during turns */
  turnBank: number;
}

// Physical constants tuned for realistic water polo athlete speed inside a 25x20m pool
const MAX_FORWARD_SPEED = 2.55; // m/s sustained water polo head-up freestyle
const MAX_BACKWARD_SPEED = 1.05; // m/s back-scull
const MAX_TURN_RATE = 2.2; // rad/s responsive turning
const FORWARD_ACCEL = 4.6;
const BACKWARD_ACCEL = 2.8;
const TURN_ACCEL = 7.4;
const WATER_DRAG = 3.2;
const ANGULAR_DRAG = 6.2;

export class SwimmingPhysics {
  private x = -2.4;
  private z = 0.0;
  private yaw = Math.PI / 2; // Facing +X toward center ball and East goal
  private forwardSpeed = 0;
  private angularVelocity = 0;
  private bodyPitch = 0;
  private turnBank = 0;
  private treadingHoldTimer = 0;
  private idleTimer = 0;
  private state: SwimState = 'treading';

  private readonly maxForwardSpeed: number;

  // Reusable scratch output (zero GC in render loop)
  private readonly snapshot: SwimPhysicsSnapshot = {
    x: -2.4,
    z: 0,
    yaw: Math.PI / 2,
    vx: 0,
    vz: 0,
    speed: 0,
    forwardSpeed: 0,
    angularVelocity: 0,
    state: 'treading',
    disturbance: 0.35,
    bodyPitch: 0,
    turnBank: 0,
  };

  constructor(initialX = -2.4, initialZ = 0.0, initialYaw = Math.PI / 2, maxForwardSpeed = MAX_FORWARD_SPEED) {
    this.maxForwardSpeed = maxForwardSpeed;
    this.reset(initialX, initialZ, initialYaw);
  }

  public reset(x = -2.4, z = 0.0, yaw = Math.PI / 2): void {
    this.x = x;
    this.z = z;
    this.yaw = yaw;
    this.forwardSpeed = 0;
    this.angularVelocity = 0;
    this.bodyPitch = 0;
    this.turnBank = 0;
    this.treadingHoldTimer = 0.4;
    this.idleTimer = 0;
    this.state = 'treading';
    this.snapshot.x = x;
    this.snapshot.z = z;
    this.snapshot.yaw = yaw;
  }

  /**
   * Smoothly nudges athlete out of player-to-player overlaps while clamping inside pool boundaries.
   */
  public applyExternalOffset(dx: number, dz: number): void {
    this.x += dx;
    this.z += dz;
    this.clampToPool();
    this.snapshot.x = this.x;
    this.snapshot.z = this.z;
  }

  /**
   * Applies a brief athletic propulsion boost along the swimmer's current facing vector
   * (e.g., jumping steal lunge) while keeping natural water drag active.
   */
  public applyVelocityImpulse(targetForwardSpeed: number): void {
    if (targetForwardSpeed > this.forwardSpeed) {
      this.forwardSpeed = targetForwardSpeed;
      this.treadingHoldTimer = 0;
      this.idleTimer = 0;
    }
  }

  private clampToPool(): void {
    const { fieldLength, width } = ARENA_CONFIG.pool;
    const goalHalfW = ARENA_CONFIG.goal.innerWidth * 0.5 + 0.55;
    const maxZ = width * 0.5 - 1.1;
    const maxX = fieldLength * 0.5 - 0.85;

    if (this.z > maxZ) this.z = maxZ;
    if (this.z < -maxZ) this.z = -maxZ;
    if (this.x > maxX) this.x = maxX;
    if (this.x < -maxX) this.x = -maxX;

    if (Math.abs(this.z) < goalHalfW) {
      const goalFrontX = ARENA_CONFIG.goal.lineX - 0.68;
      if (this.x > goalFrontX) this.x = goalFrontX;
      if (this.x < -goalFrontX) this.x = -goalFrontX;
    }
  }

  public update(deltaSeconds: number, input: SwimInput): SwimPhysicsSnapshot {
    const dt = Math.min(deltaSeconds, 0.05);

    const hasForward = Math.abs(input.forward) > 0.05;
    const hasTurn = Math.abs(input.turn) > 0.05;

    const isSprinting = Boolean(input.sprint) && input.forward > 0.1 && !input.tread;

    if (input.tread) {
      // Smoothly brake momentum and enter active treading stance
      this.treadingHoldTimer = 3.2;
      this.idleTimer = 0;
      this.forwardSpeed = THREE.MathUtils.damp(this.forwardSpeed, 0, 5.2, dt);
      this.angularVelocity = THREE.MathUtils.damp(this.angularVelocity, 0, 6.8, dt);
    } else {
      // Linear propulsion with natural water drag
      if (hasForward) {
        const sprintBoost = isSprinting ? 1.32 : 1.0;
        const targetSpeed =
          input.forward > 0
            ? input.forward * this.maxForwardSpeed * sprintBoost
            : input.forward * MAX_BACKWARD_SPEED;
        const accelRate = (input.forward > 0 ? FORWARD_ACCEL : BACKWARD_ACCEL) * (isSprinting ? 1.18 : 1.0);
        this.forwardSpeed = THREE.MathUtils.damp(this.forwardSpeed, targetSpeed, accelRate * 0.55, dt);
        this.idleTimer = 0;
        this.treadingHoldTimer = 0;
      } else {
        this.forwardSpeed = THREE.MathUtils.damp(this.forwardSpeed, 0, WATER_DRAG, dt);
      }

      // Smooth rotational agility (turns slightly snappier while moving or treading)
      if (hasTurn) {
        const targetYawRate = input.turn * MAX_TURN_RATE;
        this.angularVelocity = THREE.MathUtils.damp(this.angularVelocity, targetYawRate, TURN_ACCEL * 0.65, dt);
        this.idleTimer = 0;
      } else {
        this.angularVelocity = THREE.MathUtils.damp(this.angularVelocity, 0, ANGULAR_DRAG, dt);
      }
    }

    // Integrate orientation & position (athlete local +Z is forward)
    this.yaw += this.angularVelocity * dt;
    const dirX = Math.sin(this.yaw);
    const dirZ = Math.cos(this.yaw);
    const vx = dirX * this.forwardSpeed;
    const vz = dirZ * this.forwardSpeed;

    this.x += vx * dt;
    this.z += vz * dt;

    const prevX = this.x;
    const prevMaxX = ARENA_CONFIG.pool.fieldLength * 0.5 - 0.85;
    this.clampToPool();
    if (this.x === prevMaxX && prevX > prevMaxX && this.forwardSpeed > 0 && dirX > 0) {
      this.forwardSpeed *= 0.2;
    } else if (this.x === -prevMaxX && prevX < -prevMaxX && this.forwardSpeed > 0 && dirX < 0) {
      this.forwardSpeed *= 0.2;
    }

    // Classify swim state smoothly (Idle appears after calming down; SPACE forces Treading)
    const absSpeed = Math.abs(this.forwardSpeed);
    const absTurn = Math.abs(this.angularVelocity);

    if (this.treadingHoldTimer > 0) {
      this.treadingHoldTimer = Math.max(0, this.treadingHoldTimer - dt);
    }

    if (absSpeed > 0.28) {
      this.state = 'swimming';
      this.idleTimer = 0;
    } else if (absTurn > 0.22) {
      this.state = 'turning';
      this.idleTimer = 0;
    } else if (this.treadingHoldTimer > 0) {
      this.state = 'treading';
    } else {
      this.idleTimer += dt;
      this.state = this.idleTimer > 4.2 ? 'idle' : 'treading';
    }

    // Pitch transitions smoothly: upright when idle/treading/turning, sleek forward horizontal when swimming
    const forwardFactor = THREE.MathUtils.clamp(this.forwardSpeed / this.maxForwardSpeed, -0.4, 1.0);
    const targetPitch =
      forwardFactor > 0.08
        ? THREE.MathUtils.lerp(0.12, 1.24, Math.min(1, forwardFactor * 1.15))
        : forwardFactor < -0.08
          ? forwardFactor * 0.45
          : 0.08;

    const targetBank = -this.angularVelocity * 0.14;
    this.bodyPitch = THREE.MathUtils.damp(this.bodyPitch, targetPitch, 4.2, dt);
    this.turnBank = THREE.MathUtils.damp(this.turnBank, targetBank, 5.5, dt);

    const disturbanceTarget =
      this.state === 'swimming'
        ? THREE.MathUtils.clamp(0.45 + (absSpeed / this.maxForwardSpeed) * 0.52 + (isSprinting ? 0.1 : 0), 0.45, 1.0)
        : this.state === 'turning'
          ? 0.52
          : this.state === 'treading'
            ? 0.34
            : 0.16;

    this.snapshot.x = this.x;
    this.snapshot.z = this.z;
    this.snapshot.yaw = this.yaw;
    this.snapshot.vx = vx;
    this.snapshot.vz = vz;
    this.snapshot.speed = absSpeed;
    this.snapshot.forwardSpeed = this.forwardSpeed;
    this.snapshot.angularVelocity = this.angularVelocity;
    this.snapshot.state = this.state;
    this.snapshot.disturbance = THREE.MathUtils.damp(this.snapshot.disturbance, disturbanceTarget, 4.0, dt);
    this.snapshot.bodyPitch = this.bodyPitch;
    this.snapshot.turnBank = this.turnBank;
    return this.snapshot;
  }

  public getSnapshot(): SwimPhysicsSnapshot {
    return this.snapshot;
  }
}
