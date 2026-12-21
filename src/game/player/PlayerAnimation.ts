import * as THREE from 'three';
import type { PlayerRigJoints } from './PlayerModel';
import type { SwimPhysicsSnapshot } from './SwimmingPhysics';

export type BallPoseKind =
  | 'none'
  | 'holding'
  | 'charging'
  | 'pickup'
  | 'shooting'
  | 'passing'
  | 'gk_ready'
  | 'save_left'
  | 'save_right'
  | 'save_high'
  | 'celebrate'
  | 'disappointed'
  | 'steal_jump'
  | 'steal_reach'
  | 'steal_failed'
  | 'dislodged';

export interface BallPoseInput {
  kind: BallPoseKind;
  progress: number;
  /** Optional vertical lift above normal waterline in meters (used by jumping steal). */
  jumpLift?: number;
  /** Live world-space target for dynamic right-arm IK during steal reach/jump. */
  ikTargetWorld?: THREE.Vector3 | null;
  /** 0..1 blend weight for dynamic right-arm IK override. */
  ikWeight?: number;
}

const DEFAULT_BALL_POSE: BallPoseInput = {
  kind: 'none',
  progress: 0,
  jumpLift: 0,
  ikTargetWorld: null,
  ikWeight: 0,
};

// Skeleton constants matching PlayerModel right arm hierarchy (zero-allocation IK)
const RIGHT_SHOULDER_LOCAL_X = -0.265;
const RIGHT_SHOULDER_LOCAL_Y = 0.255;
const RIGHT_SHOULDER_LOCAL_Z = 0;
const UPPER_ARM_LEN = 0.295;
const FOREARM_SOCKET_Y = -0.34;
const FOREARM_SOCKET_Z = 0.045;
const FOREARM_LEN = Math.hypot(FOREARM_SOCKET_Y, FOREARM_SOCKET_Z);
const HAND_SOCKET_PITCH_OFFSET = Math.atan2(FOREARM_SOCKET_Z, -FOREARM_SOCKET_Y);

const _chestWorldInv = new THREE.Matrix4();
const _ikLocalTarget = new THREE.Vector3();
const _ikOut = { shX: 0, shZ: 0, elX: 0 };

function normalizeAngleRad(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function lerpAngle(from: number, to: number, t: number): number {
  const sin = Math.sin(from) * (1 - t) + Math.sin(to) * t;
  const cos = Math.cos(from) * (1 - t) + Math.cos(to) * t;
  return Math.atan2(sin, cos);
}

function smoothstep01(t: number): number {
  const c = THREE.MathUtils.clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
}

/**
 * Closed-form 2-bone analytical right-arm IK solver in chest local space.
 * Solves shoulder pitch/roll (shX, shZ) and elbow bend (elX) with anatomical clamps
 * so the athlete's palm reaches the ball's exact 3D height and offset without clipping.
 */
function solveRightArmTwoBoneIK(localTargetInChest: THREE.Vector3): void {
  const vx = localTargetInChest.x - RIGHT_SHOULDER_LOCAL_X;
  const vy = localTargetInChest.y - RIGHT_SHOULDER_LOCAL_Y;
  const vz = localTargetInChest.z - RIGHT_SHOULDER_LOCAL_Z;

  const rawDist = Math.max(0.001, Math.hypot(vx, vy, vz));
  const maxReach = UPPER_ARM_LEN + FOREARM_LEN - 0.008;
  const reachDist = THREE.MathUtils.clamp(rawDist, 0.22, maxReach);

  const px = (vx / rawDist) * reachDist;
  const py = (vy / rawDist) * reachDist;
  const pz = (vz / rawDist) * reachDist;

  // Law of cosines for elbow flexion angle (0 = straight arm, + = bent forward)
  const cosA = THREE.MathUtils.clamp(
    (UPPER_ARM_LEN * UPPER_ARM_LEN + FOREARM_LEN * FOREARM_LEN - reachDist * reachDist) /
      (2 * UPPER_ARM_LEN * FOREARM_LEN),
    -0.985,
    0.985,
  );
  const elbowBend = Math.PI - Math.acos(cosA);
  const elX = THREE.MathUtils.clamp(-(elbowBend - HAND_SOCKET_PITCH_OFFSET), -2.15, -0.06);

  // Exact rightHandSocket vector inside rightShoulder before shoulder rotation
  const yArm = -UPPER_ARM_LEN + FOREARM_SOCKET_Y * Math.cos(elX) - FOREARM_SOCKET_Z * Math.sin(elX);
  const zArm = FOREARM_SOCKET_Y * Math.sin(elX) + FOREARM_SOCKET_Z * Math.cos(elX);

  // Solve Rz(shZ) for lateral X alignment with anatomical shoulder limits (no chest clipping)
  const armNegY = Math.max(0.12, -yArm);
  const sinShZ = THREE.MathUtils.clamp(px / armNegY, -0.92, 0.92);
  const shZ = THREE.MathUtils.clamp(Math.asin(sinShZ), -1.24, 0.16);

  // Solve Rx(shX) in the chest YZ plane after Rz(shZ)
  const y1 = yArm * Math.cos(shZ);
  const z1 = zArm;
  const angLocal = Math.atan2(z1, y1);
  const angTarget = Math.atan2(pz, py);
  const shX = normalizeAngleRad(angTarget - angLocal);

  _ikOut.shX = shX;
  _ikOut.shZ = shZ;
  _ikOut.elX = elX;
}

/**
 * Continuous procedural swimming animation blender driving the modular athlete skeleton.
 * Uses continuous phase accumulators and exponential weight damping so transitions between
 * Idle, Treading Water (eggbeater), Forward Swimming (head-up freestyle), Turning, and
 * Phase 3 upper-body ball poses (Pickup, Holding, Shooting, Passing) never snap.
 */
export class PlayerAnimation {
  private eggbeaterPhase = 0;
  private strokePhase = 0;
  private breathPhase = 0;
  private kickPhase = 0;

  // Smoothly blended swim state weights
  private wIdle = 0;
  private wTread = 1;
  private wSwim = 0;
  private wTurn = 0;

  // Smoothly blended upper-body ball pose weight
  private wBallRight = 0;
  private wBallLeft = 0;
  private wBallTorso = 0;

  // Reusable damped values
  private headYaw = 0;
  private rootY = -0.14;
  private lastBallPose: BallPoseKind = 'none';

  // Facial expression & natural blinking state
  private blinkTimer = 2.4;
  private blinkProgress = -1;
  private jawOpen = 0;
  private browTilt = 0;
  private browLift = 0;

  constructor(phaseOffset = 0) {
    this.eggbeaterPhase = phaseOffset;
    this.strokePhase = phaseOffset * 1.3;
    this.breathPhase = phaseOffset * 0.7;
    this.kickPhase = phaseOffset * 1.9;
    this.blinkTimer = 1.4 + ((phaseOffset * 1.37) % 3.2);
  }

  public update(
    joints: PlayerRigJoints,
    physics: SwimPhysicsSnapshot,
    waveHeight: number,
    deltaSeconds: number,
    ballPose: BallPoseInput = DEFAULT_BALL_POSE,
  ): void {
    const dt = Math.min(deltaSeconds, 0.05);

    // Target animation weights based on current swim physics state
    const targetIdle = physics.state === 'idle' ? 1 : 0;
    const targetTread = physics.state === 'treading' ? 1 : 0;
    const targetSwim = physics.state === 'swimming' ? 1 : 0;
    const targetTurn = physics.state === 'turning' ? 1 : 0;

    const blendRate = 5.4;
    this.wIdle = THREE.MathUtils.damp(this.wIdle, targetIdle, blendRate, dt);
    this.wTread = THREE.MathUtils.damp(this.wTread, targetTread, blendRate, dt);
    this.wSwim = THREE.MathUtils.damp(this.wSwim, targetSwim, blendRate, dt);
    this.wTurn = THREE.MathUtils.damp(this.wTurn, targetTurn, blendRate, dt);

    // Normalize weights safely so pose sums stay exact
    const sum = Math.max(0.0001, this.wIdle + this.wTread + this.wSwim + this.wTurn);
    const idleW = this.wIdle / sum;
    const treadW = this.wTread / sum;
    const swimW = this.wSwim / sum;
    const turnW = this.wTurn / sum;

    // Advance continuous phases (never reset on state transitions!)
    this.breathPhase += dt * 1.45;
    this.eggbeaterPhase += dt * (4.1 + turnW * 1.4);
    const swimTempo = Math.max(0.55, Math.min(1.85, Math.abs(physics.forwardSpeed) / 1.85));
    this.strokePhase += dt * (4.6 * swimTempo + 0.5);
    this.kickPhase += dt * (11.5 * swimTempo + 1.5);

    const bp = this.breathPhase;
    const ep = this.eggbeaterPhase;
    const sp = this.strokePhase;
    const kp = this.kickPhase;

    // Slightly lift body vertically when holding, throwing, or exploding into a jumping steal
    const activeBall = ballPose.kind !== 'none';
    const isStealJump = ballPose.kind === 'steal_jump' || ballPose.kind === 'steal_reach';
    const isGkSave =
      ballPose.kind === 'save_left' ||
      ballPose.kind === 'save_right' ||
      ballPose.kind === 'save_high';
    const customJumpLift = ballPose.jumpLift ?? 0;
    const ballLift =
      customJumpLift !== 0
        ? customJumpLift
        : ballPose.kind === 'celebrate'
          ? 0.14 + Math.sin(ep * 2.4) * 0.05
          : ballPose.kind === 'save_high'
            ? 0.24 * Math.sin(THREE.MathUtils.clamp(ballPose.progress, 0, 1) * Math.PI)
            : ballPose.kind === 'save_left' || ballPose.kind === 'save_right'
              ? 0.14 * Math.sin(THREE.MathUtils.clamp(ballPose.progress, 0, 1) * Math.PI)
              : ballPose.kind === 'gk_ready'
                ? 0.04
                : ballPose.kind === 'charging'
                  ? 0.035 + THREE.MathUtils.clamp(ballPose.progress, 0, 1) * 0.06
                  : ballPose.kind === 'shooting'
                    ? 0.065
                    : ballPose.kind === 'passing'
                      ? 0.06
                      : ballPose.kind === 'holding'
                        ? 0.075
                        : ballPose.kind === 'steal_reach'
                          ? 0.085 * THREE.MathUtils.clamp(ballPose.progress, 0, 1)
                          : ballPose.kind === 'dislodged'
                            ? 0.02
                            : 0;

    const uprightY = -0.15 + ballLift + Math.sin(ep * 2.0) * 0.022 * treadW + Math.sin(bp) * 0.016 * idleW;
    const swimY = -0.015 + customJumpLift * 0.72 + Math.sin(sp * 2.0) * 0.018;
    const bodySwimBlend = isStealJump ? swimW * 0.18 : activeBall ? swimW * 0.35 : swimW;
    const targetRootY = waveHeight + THREE.MathUtils.lerp(uprightY, swimY, bodySwimBlend);
    const rootDampRate = isStealJump ? 22.0 : isGkSave ? 14.0 : 9.0;
    this.rootY = THREE.MathUtils.damp(this.rootY, targetRootY, rootDampRate, dt);

    joints.root.position.set(physics.x, this.rootY, physics.z);
    joints.root.rotation.order = 'YXZ';
    joints.root.rotation.y = physics.yaw;
    joints.root.rotation.x = isStealJump
      ? Math.min(0.24, physics.bodyPitch * 0.18)
      : activeBall
        ? physics.bodyPitch * 0.35
        : physics.bodyPitch;

    // Coordinated freestyle body roll while swimming + banking while turning
    const freestyleRoll = Math.sin(sp) * 0.28 * bodySwimBlend;
    joints.root.rotation.z = physics.turnBank * (activeBall ? 0.5 : 1) + freestyleRoll;

    // Base torso breathing and counter-twist
    const breathScale = 1 + Math.sin(bp) * 0.022 * (idleW + treadW);
    joints.chest.scale.set(breathScale, 1, breathScale);
    let spineRotY = -Math.sin(sp) * 0.14 * bodySwimBlend + physics.angularVelocity * 0.08 * turnW;
    let chestRotX = 0.04 * idleW + 0.08 * treadW - 0.12 * bodySwimBlend;

    // Head stays lifted clearly above the water surface
    const targetHeadYaw = THREE.MathUtils.clamp(physics.angularVelocity * 0.16, -0.35, 0.35);
    this.headYaw = THREE.MathUtils.damp(this.headYaw, targetHeadYaw, 6.0, dt);
    const headCounterPitch = -joints.root.rotation.x * 0.78 + Math.sin(bp) * 0.025 * idleW;
    joints.neck.rotation.x = headCounterPitch * 0.48;
    joints.head.rotation.x = headCounterPitch * 0.52;
    joints.head.rotation.y = this.headYaw;

    // Subtle hip posture
    joints.hips.rotation.x = 0.12 * (activeBall ? Math.max(treadW, 0.65) : treadW);

    // -------------------------------------------------------------------------
    // BASE ARMS: Idle drift + Treading scull + Head-Up Freestyle stroke + Turn sweep
    // -------------------------------------------------------------------------
    const isBackwards = physics.forwardSpeed < -0.15;
    const strokeDir = isBackwards ? -1 : 1;

    // Left arm base targets
    const lIdleShX = -0.32 + Math.sin(bp * 0.8) * 0.06;
    const lIdleShZ = 0.34 + Math.cos(bp * 0.7) * 0.05;
    const lIdleElX = -0.52;

    const lTreadShX = -0.62 + Math.sin(ep) * 0.24;
    const lTreadShZ = 0.52 + Math.cos(ep) * 0.28;
    const lTreadElX = -0.78 - Math.sin(ep) * 0.22;

    const lSwimPhase = sp * strokeDir;
    const lSwimSin = Math.sin(lSwimPhase);
    const lSwimCos = Math.cos(lSwimPhase);
    const lSwimRecovery = Math.max(0, lSwimSin);
    const lSwimShZ = 0.22 + lSwimRecovery * 0.36;
    const lSwimElX = -0.22 - lSwimRecovery * 0.92;

    const turnSign = Math.sign(physics.angularVelocity || 0);
    const lTurnShX = -0.58 + Math.sin(ep * 1.15) * 0.34;
    const lTurnShZ = 0.62 + (turnSign < 0 ? 0.22 : -0.1) + Math.cos(ep * 1.15) * 0.22;
    const lTurnElX = -0.72;

    const lBaseShX = lIdleShX * idleW + lTreadShX * treadW + lTurnShX * turnW;
    const lBaseW = Math.max(0.0001, idleW + treadW + turnW);
    const lBlendedSin = Math.sin(lBaseShX / lBaseW) * (1 - swimW) + lSwimSin * swimW;
    const lBlendedCos = Math.cos(lBaseShX / lBaseW) * (1 - swimW) + lSwimCos * swimW;

    let finalLShX = Math.atan2(lBlendedSin, lBlendedCos);
    let finalLShZ = lIdleShZ * idleW + lTreadShZ * treadW + lSwimShZ * swimW + lTurnShZ * turnW;
    let finalLElX = lIdleElX * idleW + lTreadElX * treadW + lSwimElX * swimW + lTurnElX * turnW;

    // Right arm base targets (opposite phase)
    const rIdleShX = -0.32 + Math.sin(bp * 0.8 + 1.3) * 0.06;
    const rIdleShZ = -0.34 - Math.cos(bp * 0.7 + 1.1) * 0.05;
    const rIdleElX = -0.52;

    const rTreadShX = -0.62 + Math.sin(ep + Math.PI) * 0.24;
    const rTreadShZ = -0.52 - Math.cos(ep + Math.PI) * 0.28;
    const rTreadElX = -0.78 - Math.sin(ep + Math.PI) * 0.22;

    const rSwimPhase = sp * strokeDir + Math.PI;
    const rSwimSin = Math.sin(rSwimPhase);
    const rSwimCos = Math.cos(rSwimPhase);
    const rSwimRecovery = Math.max(0, rSwimSin);
    const rSwimShZ = -0.22 - rSwimRecovery * 0.36;
    const rSwimElX = -0.22 - rSwimRecovery * 0.92;

    const rTurnShX = -0.58 + Math.sin(ep * 1.15 + Math.PI) * 0.34;
    const rTurnShZ = -0.62 + (turnSign > 0 ? -0.22 : 0.1) - Math.cos(ep * 1.15 + Math.PI) * 0.22;
    const rTurnElX = -0.72;

    const rBaseShX = rIdleShX * idleW + rTreadShX * treadW + rTurnShX * turnW;
    const rBlendedSin = Math.sin(rBaseShX / lBaseW) * (1 - swimW) + rSwimSin * swimW;
    const rBlendedCos = Math.cos(rBaseShX / lBaseW) * (1 - swimW) + rSwimCos * swimW;

    let finalRShX = Math.atan2(rBlendedSin, rBlendedCos);
    let finalRShZ = rIdleShZ * idleW + rTreadShZ * treadW + rSwimShZ * swimW + rTurnShZ * turnW;
    let finalRElX = rIdleElX * idleW + rTreadElX * treadW + rSwimElX * swimW + rTurnElX * turnW;

    // -------------------------------------------------------------------------
    // BALL ACTION UPPER-BODY POSES (Holding, Pickup, Shooting, Passing)
    // Legs keep eggbeater / flutter kicking continuously underneath.
    // -------------------------------------------------------------------------
    if (ballPose.kind !== 'none') {
      this.lastBallPose = ballPose.kind;
    }

    const targetRightW = activeBall ? 1 : 0;
    const targetLeftW = activeBall
      ? ballPose.kind === 'gk_ready' ||
        isGkSave ||
        ballPose.kind === 'celebrate' ||
        ballPose.kind === 'disappointed'
        ? 1
        : 0.85
      : 0;
    const targetTorsoW = activeBall ? 1 : 0;
    const armRate =
      ballPose.kind === 'shooting' ||
      ballPose.kind === 'passing' ||
      isStealJump ||
      isGkSave
        ? 22
        : 11;

    this.wBallRight = THREE.MathUtils.damp(this.wBallRight, targetRightW, armRate, dt);
    this.wBallLeft = THREE.MathUtils.damp(this.wBallLeft, targetLeftW, armRate, dt);
    this.wBallTorso = THREE.MathUtils.damp(this.wBallTorso, targetTorsoW, armRate, dt);

    if (this.wBallRight > 0.002) {
      const p = THREE.MathUtils.clamp(ballPose.progress, 0, 1);
      const bob = Math.sin(ep * 1.4) * 0.04;

      // Default to elevated water polo ball-holding threat pose (ball clearly above head/waterline)
      const isHolding = ballPose.kind === 'holding';
      let poseRShX = isHolding ? -2.02 + bob * 1.15 : finalRShX;
      let poseRShZ = isHolding ? -0.32 + Math.sin(bp * 0.9) * 0.04 : finalRShZ;
      let poseRElX = isHolding ? -1.04 + Math.cos(ep * 1.4) * 0.06 : finalRElX;
      let poseLShX = isHolding ? -0.88 + Math.sin(ep) * 0.2 : finalLShX;
      let poseLShZ = isHolding ? 0.58 + Math.cos(ep) * 0.14 : finalLShZ;
      let poseLElX = isHolding ? -0.62 : finalLElX;
      let poseSpineY = isHolding ? -0.18 + Math.sin(bp * 0.85) * 0.04 : spineRotY;
      let poseChestX = isHolding ? 0.04 : chestRotX;

      if (ballPose.kind === 'charging') {
        // Gradually coil torso & shooting arm back behind the ear as charge rises 0 -> 100%
        const t = smoothstep01(p);
        const tension = p > 0.68 ? Math.sin(ep * 10.5) * 0.018 * ((p - 0.68) / 0.32) : 0;
        poseRShX = lerpAngle(-2.02, 2.66, t) + tension;
        poseRShZ = THREE.MathUtils.lerp(-0.32, -0.46, t);
        poseRElX = THREE.MathUtils.lerp(-1.04, -0.66, t) + tension * 0.6;
        poseSpineY = THREE.MathUtils.lerp(-0.18, -0.68, t);
        poseChestX = THREE.MathUtils.lerp(0.04, -0.14, t);
        poseLShX = THREE.MathUtils.lerp(-0.88, -1.46, t);
        poseLShZ = THREE.MathUtils.lerp(0.58, 0.30, t);
        poseLElX = THREE.MathUtils.lerp(-0.62, -0.42, t);
      } else if (this.lastBallPose === 'pickup' && ballPose.kind === 'pickup') {
        if (p < 0.44) {
          // Reach down & forward to meet the floating ball at waterline
          const t = smoothstep01(p / 0.44);
          poseRShX = THREE.MathUtils.lerp(-0.95, -1.16, t);
          poseRShZ = THREE.MathUtils.lerp(-0.34, -0.14, t);
          poseRElX = THREE.MathUtils.lerp(-0.72, -0.22, t);
          poseChestX = THREE.MathUtils.lerp(0.06, 0.28, t);
          poseSpineY = THREE.MathUtils.lerp(0, -0.16, t);
          poseLShX = -0.68;
          poseLShZ = 0.62;
          poseLElX = -0.64;
        } else {
          // Lift attached ball cleanly up out of water into elevated holding threat pose
          const t = smoothstep01((p - 0.44) / 0.56);
          poseRShX = THREE.MathUtils.lerp(-1.16, -2.02, t);
          poseRShZ = THREE.MathUtils.lerp(-0.14, -0.32, t);
          poseRElX = THREE.MathUtils.lerp(-0.22, -1.04, t);
          poseChestX = THREE.MathUtils.lerp(0.28, 0.04, t);
          poseSpineY = THREE.MathUtils.lerp(-0.16, -0.18, t);
          poseLShX = -0.82;
          poseLShZ = 0.58;
          poseLElX = -0.62;
        }
      } else if (this.lastBallPose === 'shooting' && ballPose.kind === 'shooting') {
        if (p < 0.32) {
          // 1. Power wind-up: torso coils right, right arm loads high & back behind ear
          const t = smoothstep01(p / 0.32);
          poseRShX = lerpAngle(-2.02, 2.55, t);
          poseRShZ = THREE.MathUtils.lerp(-0.32, -0.44, t);
          poseRElX = THREE.MathUtils.lerp(-1.04, -0.68, t);
          poseSpineY = THREE.MathUtils.lerp(-0.18, -0.62, t);
          poseChestX = THREE.MathUtils.lerp(0.04, -0.12, t);
          poseLShX = THREE.MathUtils.lerp(-0.92, -1.42, t);
          poseLShZ = THREE.MathUtils.lerp(0.56, 0.32, t);
          poseLElX = -0.45;
        } else if (p < 0.50) {
          // 2. Explosive forward whip toward release frame (p = 0.50)
          const t = smoothstep01((p - 0.32) / 0.18);
          poseRShX = lerpAngle(2.55, -2.05, t);
          poseRShZ = THREE.MathUtils.lerp(-0.44, -0.22, t);
          poseRElX = THREE.MathUtils.lerp(-0.68, -0.28, t);
          poseSpineY = THREE.MathUtils.lerp(-0.62, 0.48, t);
          poseChestX = THREE.MathUtils.lerp(-0.12, 0.22, t);
          poseLShX = THREE.MathUtils.lerp(-1.42, -0.28, t);
          poseLShZ = THREE.MathUtils.lerp(0.32, 0.72, t);
          poseLElX = -0.78;
        } else if (p < 0.80) {
          // 3. Follow-through sweeps diagonally across chest
          const t = smoothstep01((p - 0.50) / 0.30);
          poseRShX = THREE.MathUtils.lerp(-2.05, -0.82, t);
          poseRShZ = THREE.MathUtils.lerp(-0.22, 0.28, t);
          poseRElX = THREE.MathUtils.lerp(-0.28, -0.62, t);
          poseSpineY = THREE.MathUtils.lerp(0.48, 0.34, t);
          poseChestX = THREE.MathUtils.lerp(0.22, 0.18, t);
          poseLShX = -0.42;
          poseLShZ = 0.68;
          poseLElX = -0.72;
        } else {
          // 4. Recover smoothly toward neutral treading/swimming
          const t = smoothstep01((p - 0.80) / 0.20);
          poseRShX = THREE.MathUtils.lerp(-0.82, finalRShX, t);
          poseRShZ = THREE.MathUtils.lerp(0.28, finalRShZ, t);
          poseRElX = THREE.MathUtils.lerp(-0.62, finalRElX, t);
          poseSpineY = THREE.MathUtils.lerp(0.34, spineRotY, t);
          poseChestX = THREE.MathUtils.lerp(0.18, chestRotX, t);
          poseLShX = THREE.MathUtils.lerp(-0.42, finalLShX, t);
          poseLShZ = THREE.MathUtils.lerp(0.68, finalLShZ, t);
          poseLElX = THREE.MathUtils.lerp(-0.72, finalLElX, t);
        }
      } else if (this.lastBallPose === 'passing' && ballPose.kind === 'passing') {
        if (p < 0.28) {
          // Compact overhead/shoulder load distinct from full shot wind-up
          const t = smoothstep01(p / 0.28);
          poseRShX = THREE.MathUtils.lerp(-2.02, -2.38, t);
          poseRShZ = THREE.MathUtils.lerp(-0.32, -0.28, t);
          poseRElX = THREE.MathUtils.lerp(-1.04, -0.98, t);
          poseSpineY = THREE.MathUtils.lerp(-0.18, -0.28, t);
          poseChestX = THREE.MathUtils.lerp(0.04, -0.04, t);
          poseLShX = -1.08;
          poseLShZ = 0.42;
          poseLElX = -0.52;
        } else if (p < 0.52) {
          // Smooth upward-arc chest/overhead push to release (p = 0.52)
          const t = smoothstep01((p - 0.28) / 0.24);
          poseRShX = THREE.MathUtils.lerp(-2.35, -1.92, t);
          poseRShZ = THREE.MathUtils.lerp(-0.28, -0.14, t);
          poseRElX = THREE.MathUtils.lerp(-1.05, -0.46, t);
          poseSpineY = THREE.MathUtils.lerp(-0.28, 0.22, t);
          poseChestX = THREE.MathUtils.lerp(-0.04, 0.12, t);
          poseLShX = THREE.MathUtils.lerp(-1.08, -0.58, t);
          poseLShZ = THREE.MathUtils.lerp(0.42, 0.62, t);
          poseLElX = -0.64;
        } else if (p < 0.80) {
          // Controlled brief follow-through upward
          const t = smoothstep01((p - 0.52) / 0.28);
          poseRShX = THREE.MathUtils.lerp(-1.92, -1.35, t);
          poseRShZ = THREE.MathUtils.lerp(-0.14, -0.08, t);
          poseRElX = THREE.MathUtils.lerp(-0.46, -0.55, t);
          poseSpineY = THREE.MathUtils.lerp(0.22, 0.10, t);
          poseChestX = THREE.MathUtils.lerp(0.12, 0.08, t);
          poseLShX = -0.62;
          poseLShZ = 0.56;
          poseLElX = -0.64;
        } else {
          // Smooth blend back into normal swim/tread arms
          const t = smoothstep01((p - 0.80) / 0.20);
          poseRShX = THREE.MathUtils.lerp(-1.35, finalRShX, t);
          poseRShZ = THREE.MathUtils.lerp(-0.08, finalRShZ, t);
          poseRElX = THREE.MathUtils.lerp(-0.55, finalRElX, t);
          poseSpineY = THREE.MathUtils.lerp(0.10, spineRotY, t);
          poseChestX = THREE.MathUtils.lerp(0.08, chestRotX, t);
          poseLShX = THREE.MathUtils.lerp(-0.62, finalLShX, t);
          poseLShZ = THREE.MathUtils.lerp(0.56, finalLShZ, t);
          poseLElX = THREE.MathUtils.lerp(-0.64, finalLElX, t);
        }
      } else if (ballPose.kind === 'gk_ready') {
        // Alert goalkeeper stance: wide sculling hands ready to explode upward or sideways
        poseRShX = -0.95 + Math.sin(ep * 1.1) * 0.14;
        poseRShZ = -0.82 + Math.cos(ep * 1.1) * 0.14;
        poseRElX = -0.92;
        poseLShX = -0.95 + Math.sin(ep * 1.1 + Math.PI) * 0.14;
        poseLShZ = 0.82 - Math.cos(ep * 1.1 + Math.PI) * 0.14;
        poseLElX = -0.92;
        poseSpineY = 0;
        poseChestX = 0.1;
      } else if (ballPose.kind === 'save_left' || ballPose.kind === 'save_right' || ballPose.kind === 'save_high') {
        // Explosive reach reaction toward incoming shot trajectory
        const arc = Math.sin(THREE.MathUtils.clamp(p, 0, 1) * Math.PI);
        if (ballPose.kind === 'save_high') {
          poseRShX = lerpAngle(-0.95, -2.95, arc);
          poseRShZ = THREE.MathUtils.lerp(-0.7, -0.26, arc);
          poseRElX = THREE.MathUtils.lerp(-0.85, -0.18, arc);
          poseLShX = lerpAngle(-0.95, -2.95, arc);
          poseLShZ = THREE.MathUtils.lerp(0.7, 0.26, arc);
          poseLElX = THREE.MathUtils.lerp(-0.85, -0.18, arc);
          poseChestX = -0.12 * arc;
        } else if (ballPose.kind === 'save_left') {
          poseLShX = lerpAngle(-0.95, -2.45, arc);
          poseLShZ = THREE.MathUtils.lerp(0.75, 1.38, arc);
          poseLElX = THREE.MathUtils.lerp(-0.82, -0.18, arc);
          poseRShX = lerpAngle(-0.95, -2.1, arc * 0.7);
          poseRShZ = THREE.MathUtils.lerp(-0.75, 0.25, arc);
          poseRElX = -0.45;
          poseSpineY = 0.28 * arc;
          poseChestX = 0.12 * arc;
        } else {
          poseRShX = lerpAngle(-0.95, -2.45, arc);
          poseRShZ = THREE.MathUtils.lerp(-0.75, -1.38, arc);
          poseRElX = THREE.MathUtils.lerp(-0.82, -0.18, arc);
          poseLShX = lerpAngle(-0.95, -2.1, arc * 0.7);
          poseLShZ = THREE.MathUtils.lerp(0.75, -0.25, arc);
          poseLElX = -0.45;
          poseSpineY = -0.28 * arc;
          poseChestX = 0.12 * arc;
        }
      } else if (ballPose.kind === 'celebrate') {
        // Joyful water polo goal celebration: both arms raised high punching toward the sky
        const pump = Math.sin(ep * 3.1) * 0.24;
        const sway = Math.cos(ep * 1.55) * 0.14;
        poseRShX = -2.86 + pump;
        poseRShZ = -0.34 - Math.abs(sway) * 0.22;
        poseRElX = -0.36 + Math.sin(ep * 3.1) * 0.2;
        poseLShX = -2.86 - pump;
        poseLShZ = 0.34 + Math.abs(sway) * 0.22;
        poseLElX = -0.36 - Math.sin(ep * 3.1) * 0.2;
        poseSpineY = sway;
        poseChestX = -0.14;
      } else if (ballPose.kind === 'disappointed') {
        // Subtle hunched reaction after conceding a goal
        const slump = Math.sin(bp * 1.1) * 0.04;
        poseRShX = -0.58 + slump;
        poseRShZ = -0.24;
        poseRElX = -1.18;
        poseLShX = -0.58 + slump;
        poseLShZ = 0.24;
        poseLElX = -1.18;
        poseSpineY = Math.sin(ep * 0.9) * 0.09;
        poseChestX = 0.22;
      } else if (ballPose.kind === 'steal_jump' || ballPose.kind === 'steal_reach') {
        // Fast athletic jumping steal: coil & explode upward while twisting torso toward opponent ball
        const reach = smoothstep01(Math.max(p, ballPose.ikWeight ?? p));
        let desiredTwist = 0.34 * reach;
        let desiredLean = 0.14 * reach;
        if (ballPose.ikTargetWorld) {
          const toTargetYaw = Math.atan2(
            ballPose.ikTargetWorld.x - physics.x,
            ballPose.ikTargetWorld.z - physics.z,
          );
          const relYaw = normalizeAngleRad(toTargetYaw - physics.yaw);
          desiredTwist = THREE.MathUtils.clamp(0.28 + relYaw * 0.55, -0.52, 0.62) * reach;
          const heightDelta = ballPose.ikTargetWorld.y - (this.rootY + 0.38);
          desiredLean = THREE.MathUtils.clamp(0.22 - heightDelta * 0.35, -0.14, 0.30) * reach;
        }
        poseRShX = lerpAngle(-0.78, -2.02, reach);
        poseRShZ = THREE.MathUtils.lerp(-0.36, -0.04, reach);
        poseRElX = THREE.MathUtils.lerp(-0.78, -0.12, reach);
        poseSpineY = THREE.MathUtils.lerp(0.0, desiredTwist, reach);
        poseChestX = THREE.MathUtils.lerp(0.04, desiredLean, reach);
        // Left arm sweeps aggressively down & outward against the water for upward lift
        poseLShX = -0.52 - Math.sin(reach * Math.PI) * 0.42;
        poseLShZ = 0.88 + reach * 0.28;
        poseLElX = -0.58;
      } else if (ballPose.kind === 'steal_failed') {
        // Smooth water re-entry & arm recovery after an unsuccessful reach
        const rec = smoothstep01(p);
        poseRShX = lerpAngle(-1.82, finalRShX, rec);
        poseRShZ = THREE.MathUtils.lerp(-0.14, finalRShZ, rec);
        poseRElX = lerpAngle(-0.22, finalRElX, rec);
        poseSpineY = THREE.MathUtils.lerp(0.22, spineRotY, rec);
        poseChestX = THREE.MathUtils.lerp(0.14, chestRotX, rec);
        poseLShX = THREE.MathUtils.lerp(-0.62, finalLShX, rec);
        poseLShZ = THREE.MathUtils.lerp(0.76, finalLShZ, rec);
        poseLElX = THREE.MathUtils.lerp(-0.62, finalLElX, rec);
      } else if (ballPose.kind === 'dislodged') {
        // Natural startled recoil when the ball is knocked out of the athlete's hand
        const recoil = Math.sin(Math.min(1, p) * Math.PI);
        poseRShX = THREE.MathUtils.lerp(-1.25, -0.72, recoil);
        poseRShZ = THREE.MathUtils.lerp(-0.34, -0.96, recoil);
        poseRElX = THREE.MathUtils.lerp(-0.55, -0.92, recoil);
        poseLShX = -0.82;
        poseLShZ = 0.72 + recoil * 0.28;
        poseLElX = -0.64;
        poseSpineY = -0.34 * recoil;
        poseChestX = -0.16 * recoil;
      }

      finalRShX = lerpAngle(finalRShX, poseRShX, this.wBallRight);
      finalRShZ = THREE.MathUtils.lerp(finalRShZ, poseRShZ, this.wBallRight);
      finalRElX = THREE.MathUtils.lerp(finalRElX, poseRElX, this.wBallRight);

      finalLShX = lerpAngle(finalLShX, poseLShX, this.wBallLeft);
      finalLShZ = THREE.MathUtils.lerp(finalLShZ, poseLShZ, this.wBallLeft);
      finalLElX = THREE.MathUtils.lerp(finalLElX, poseLElX, this.wBallLeft);

      spineRotY = THREE.MathUtils.lerp(spineRotY, poseSpineY, this.wBallTorso);
      chestRotX = THREE.MathUtils.lerp(chestRotX, poseChestX, this.wBallTorso);
    }

    joints.spine.rotation.y = spineRotY;
    joints.chest.rotation.x = chestRotX;

    // Dynamic 2-bone analytical right-arm IK tracking the live 3D ball world position
    const ikW = THREE.MathUtils.clamp(ballPose.ikWeight ?? 0, 0, 1);
    if (
      (ballPose.kind === 'steal_jump' || ballPose.kind === 'steal_reach') &&
      ballPose.ikTargetWorld &&
      ikW > 0.01 &&
      this.wBallRight > 0.01
    ) {
      joints.root.updateMatrixWorld(true);
      _chestWorldInv.copy(joints.chest.matrixWorld).invert();
      _ikLocalTarget.copy(ballPose.ikTargetWorld).applyMatrix4(_chestWorldInv);
      solveRightArmTwoBoneIK(_ikLocalTarget);

      const blend = ikW * this.wBallRight;
      finalRShX = lerpAngle(finalRShX, _ikOut.shX, blend);
      finalRShZ = THREE.MathUtils.lerp(finalRShZ, _ikOut.shZ, blend);
      finalRElX = THREE.MathUtils.lerp(finalRElX, _ikOut.elX, blend);
    }

    joints.leftShoulder.rotation.set(finalLShX, 0, finalLShZ);
    joints.leftElbow.rotation.x = finalLElX;
    joints.rightShoulder.rotation.set(finalRShX, 0, finalRShZ);
    joints.rightElbow.rotation.x = finalRElX;

    // -------------------------------------------------------------------------
    // LEGS: Eggbeater circular kicks (Treading/Turning) + Flutter kick (Swimming) + Relaxed drift (Idle)
    // -------------------------------------------------------------------------
    const eggL = ep;
    const eggR = ep + Math.PI;

    // Left leg
    const lIdleHipX = -0.18 + Math.sin(bp * 0.9) * 0.08;
    const lIdleHipZ = 0.10;
    const lIdleKneeX = 0.22 + Math.cos(bp * 0.9) * 0.08;

    const lTreadHipX = -0.52 + Math.sin(eggL) * 0.26;
    const lTreadHipZ = 0.34 + Math.cos(eggL) * 0.22;
    const lTreadKneeX = 0.88 + Math.cos(eggL) * 0.34;
    const lTreadAnkleX = 0.36 + Math.sin(eggL) * 0.24;

    const lSwimHipX = Math.sin(kp) * 0.22;
    const lSwimHipZ = 0.04;
    const lSwimKneeX = Math.max(0.05, 0.16 + Math.cos(kp) * 0.24);
    const lSwimAnkleX = 0.48 + Math.sin(kp) * 0.16;

    // Explosive downward scissor/eggbeater kick surge during jumping steal
    const jumpKickSurge = isStealJump ? Math.sin(THREE.MathUtils.clamp(ballPose.progress, 0, 1) * Math.PI) : 0;

    joints.leftHip.rotation.set(
      lIdleHipX * idleW + lTreadHipX * (treadW + turnW) + lSwimHipX * swimW + jumpKickSurge * 0.42,
      0,
      lIdleHipZ * idleW + lTreadHipZ * (treadW + turnW) + lSwimHipZ * swimW + jumpKickSurge * 0.16,
    );
    joints.leftKnee.rotation.x =
      lIdleKneeX * idleW + lTreadKneeX * (treadW + turnW) + lSwimKneeX * swimW - jumpKickSurge * 0.35;
    joints.leftAnkle.rotation.x =
      0.18 * idleW + lTreadAnkleX * (treadW + turnW) + lSwimAnkleX * swimW + jumpKickSurge * 0.25;

    // Right leg (counter-rotating eggbeater / alternating flutter kick)
    const rIdleHipX = -0.18 + Math.sin(bp * 0.9 + 1.6) * 0.08;
    const rIdleHipZ = -0.10;
    const rIdleKneeX = 0.22 + Math.cos(bp * 0.9 + 1.6) * 0.08;

    const rTreadHipX = -0.52 + Math.sin(eggR) * 0.26;
    const rTreadHipZ = -0.34 - Math.cos(eggR) * 0.22;
    const rTreadKneeX = 0.88 + Math.cos(eggR) * 0.34;
    const rTreadAnkleX = 0.36 + Math.sin(eggR) * 0.24;

    const rSwimHipX = Math.sin(kp + Math.PI) * 0.22;
    const rSwimHipZ = -0.04;
    const rSwimKneeX = Math.max(0.05, 0.16 + Math.cos(kp + Math.PI) * 0.24);
    const rSwimAnkleX = 0.48 + Math.sin(kp + Math.PI) * 0.16;

    joints.rightHip.rotation.set(
      rIdleHipX * idleW + rTreadHipX * (treadW + turnW) + rSwimHipX * swimW - jumpKickSurge * 0.28,
      0,
      rIdleHipZ * idleW + rTreadHipZ * (treadW + turnW) + rSwimHipZ * swimW - jumpKickSurge * 0.16,
    );
    joints.rightKnee.rotation.x =
      rIdleKneeX * idleW + rTreadKneeX * (treadW + turnW) + rSwimKneeX * swimW - jumpKickSurge * 0.24;
    joints.rightAnkle.rotation.x =
      0.18 * idleW + rTreadAnkleX * (treadW + turnW) + rSwimAnkleX * swimW + jumpKickSurge * 0.25;

    // -------------------------------------------------------------------------
    // FACIAL EXPRESSIONS & NATURAL EYE BLINKING
    // -------------------------------------------------------------------------
    this.blinkTimer -= dt;
    if (this.blinkTimer <= 0 && this.blinkProgress < 0) {
      this.blinkProgress = 0;
      this.blinkTimer = 2.6 + ((Math.sin(bp * 2.7 + ep) * 0.5 + 0.5) * 2.8);
    }
    let blinkClose = 0;
    if (this.blinkProgress >= 0) {
      this.blinkProgress += dt / 0.14;
      if (this.blinkProgress >= 1) {
        this.blinkProgress = -1;
      } else {
        blinkClose = Math.sin(this.blinkProgress * Math.PI);
      }
    }

    let targetJawOpen = swimW * 0.08;
    let targetBrowTilt = 0.02;
    let targetBrowLift = 0;
    let eyeNarrow = 0;

    if (ballPose.kind === 'celebrate') {
      targetJawOpen = 0.34 + Math.sin(ep * 3.1) * 0.08;
      targetBrowTilt = -0.14;
      targetBrowLift = 0.005;
    } else if (ballPose.kind === 'shooting' || ballPose.kind === 'charging' || isStealJump || isGkSave) {
      targetJawOpen = 0.22;
      targetBrowTilt = 0.18;
      targetBrowLift = -0.002;
      eyeNarrow = 0.24;
    } else if (ballPose.kind === 'dislodged' || ballPose.kind === 'steal_failed' || ballPose.kind === 'disappointed') {
      targetJawOpen = ballPose.kind === 'dislodged' ? 0.24 : 0.06;
      targetBrowTilt = -0.1;
      targetBrowLift = 0.004;
    } else if (ballPose.kind === 'holding' || ballPose.kind === 'gk_ready') {
      targetJawOpen = 0.05;
      targetBrowTilt = 0.1;
      eyeNarrow = 0.1;
    }

    this.jawOpen = THREE.MathUtils.damp(this.jawOpen, targetJawOpen, 14, dt);
    this.browTilt = THREE.MathUtils.damp(this.browTilt, targetBrowTilt, 10, dt);
    this.browLift = THREE.MathUtils.damp(this.browLift, targetBrowLift, 10, dt);

    const face = joints.face;
    face.jawPivot.rotation.x = this.jawOpen;
    face.upperLip.position.y = 0.045 + this.jawOpen * 0.008;

    const upperLidAngle = THREE.MathUtils.lerp(-0.78 + eyeNarrow * 0.35, 0.04, blinkClose);
    const lowerLidAngle = THREE.MathUtils.lerp(0.52 - eyeNarrow * 0.2, 0.02, blinkClose);
    face.leftEyelidUpper.rotation.x = upperLidAngle;
    face.rightEyelidUpper.rotation.x = upperLidAngle;
    face.leftEyelidLower.rotation.x = lowerLidAngle;
    face.rightEyelidLower.rotation.x = lowerLidAngle;

    face.leftEyebrow.rotation.z = -0.06 - this.browTilt;
    face.rightEyebrow.rotation.z = 0.06 + this.browTilt;
    face.leftEyebrow.position.y = 0.125 + this.browLift;
    face.rightEyebrow.position.y = 0.125 + this.browLift;

    const eyeYaw = THREE.MathUtils.clamp(this.headYaw * 0.45, -0.18, 0.18);
    face.leftEyeGaze.rotation.y = eyeYaw;
    face.rightEyeGaze.rotation.y = eyeYaw;
  }
}

