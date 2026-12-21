import * as THREE from 'three';
import type { ResourceRegistry } from '../core/ResourceRegistry';
import { createPlayerModel, type PlayerModelInstance } from '../player/PlayerModel';
import type { SharedPlayerAssets } from '../player/SharedPlayerAssets';
import { SwimmingPhysics, type SwimInput, type SwimPhysicsSnapshot } from '../player/SwimmingPhysics';
import { PlayerAnimation, type BallPoseInput } from '../player/PlayerAnimation';
import { WaterInteraction } from '../player/WaterInteraction';
import { PickupAnimation } from '../ball/PickupAnimation';
import { ShootingAnimation } from '../ball/ShootingAnimation';
import { PassingAnimation } from '../ball/PassingAnimation';
import {
  STEAL_CONFIG,
  StealSystem,
  type StealFoulReason,
  type StealUpdateResult,
} from '../ball/StealSystem';
import { GoalkeeperAI } from './GoalkeeperAI';
import { POSSESSION_TIMING_CONFIG, type TeamCoordinator } from './TeamCoordinator';
import {
  getAttackDirectionX,
  getOpponentGoalX,
  type AIState,
  type BallContext,
  type PlayerAgentView,
  type TacticalAIState,
  type TeamId,
  type TeamRosterEntry,
} from './TeamTypes';

export interface AIActionCallbacks {
  requestPickup: (agentId: string) => boolean;
  onAttachBall: (agentId: string) => void;
  onReleaseShot: (
    agentId: string,
    targetX: number,
    targetY: number,
    targetZ: number,
    shotPower?: number,
  ) => void;
  onReleasePass: (
    agentId: string,
    targetX: number,
    targetZ: number,
    targetAgentId: string | null,
  ) => void;
  onStealJump?: (agentId: string) => void;
  onStealLand?: (agentId: string) => void;
  onStealDislodged?: (
    stealerId: string,
    dislodgedCarrierId: string | null,
    knockVelocity: THREE.Vector3,
  ) => void;
  onStealFoul?: (stealerId: string, offendingTeam: TeamId, reason: StealFoulReason) => void;
  onStealThreat?: (
    stealerId: string,
    targetCarrierId: string,
    stealerX: number,
    stealerZ: number,
  ) => void;
}

export interface AIKickoffOverride {
  mode: 'lineup' | 'sprint_ball';
  targetX: number;
  targetZ: number;
  faceX: number;
  faceZ: number;
}

function normalizeAngle(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/**
 * Autonomous water polo athlete controller implementing the structured tactical
 * decision state machine with Phase 10 possession settlement and patient passing AI.
 */
export class AIPlayerController {
  public readonly entry: TeamRosterEntry;
  public readonly group = new THREE.Group();
  public readonly model: PlayerModelInstance;
  public readonly physics: SwimmingPhysics;
  public readonly animation: PlayerAnimation;
  public readonly waterInteraction: WaterInteraction;
  public readonly goalkeeperAI: GoalkeeperAI | null;

  public readonly pickupAnim = new PickupAnimation();
  public readonly shootingAnim = new ShootingAnimation();
  public readonly passingAnim = new PassingAnimation();
  public readonly stealSystem: StealSystem | null;

  public aiState: AIState = 'Positioning';
  public tacticalState: TacticalAIState = 'HOLD_POSITION';
  public targetX: number;
  public targetZ: number;
  public movementPriority = 1;
  public ballAwarenessDist = 99;
  public opponentAwarenessDist = 99;
  public markedOpponentId: string | null = null;

  private smoothTargetX: number;
  private smoothTargetZ: number;
  private hasBall = false;

  // Deterministic possession & preparation timers (zero random spam, never force release)
  private holdTimer = 0;
  private nextShotEvalTime: number = POSSESSION_TIMING_CONFIG.minSettleSeconds;
  private nextPassEvalTime: number = POSSESSION_TIMING_CONFIG.normalEvalMinSeconds;
  private prepareTimer = 0;
  private shootCooldown = 1.4;
  private passCooldown = 0.7;
  private pickupCooldown = 0;
  private actionTargetX = 0;
  private actionTargetY = 0.52;
  private actionTargetZ = 0;
  private actionTargetPower = 0.72;
  private actionTargetAgentId: string | null = null;
  private carrierPivotTimer = 0;
  private pivotTargetX = 0;
  private pivotTargetZ = 0;
  private dislodgedTimer = 0;
  private dislodgedDuration = 0.55;
  private stealThreatTimer = 0;
  private stealThreatX = 0;
  private stealThreatZ = 0;

  private stealDecisionCooldown = 0;
  private stealReactionAccum = 0;
  private stealBurstFired = false;
  private lastStealResult: StealUpdateResult | null = null;
  private readonly _stealerHandWorld = new THREE.Vector3();
  private readonly _ballWorldVec = new THREE.Vector3();

  // Goalkeeper direct smooth lateral position (keeps facing toward ball)
  private gkX = 0;
  private gkZ = 0;
  private gkVx = 0;
  private gkVz = 0;

  private readonly input: SwimInput = { forward: 0, turn: 0, tread: false };
  private readonly ballPose: BallPoseInput = { kind: 'none', progress: 0 };
  private readonly agentView: PlayerAgentView;

  constructor(
    entry: TeamRosterEntry,
    registry: ResourceRegistry,
    maxAnisotropy: number,
    sharedAssets: SharedPlayerAssets,
    phaseOffset: number,
  ) {
    this.entry = entry;
    this.group.name = `AI_${entry.id}`;
    this.targetX = entry.homeX;
    this.targetZ = entry.homeZ;
    this.smoothTargetX = entry.homeX;
    this.smoothTargetZ = entry.homeZ;

    this.model = createPlayerModel(registry, maxAnisotropy, {
      sharedAssets,
      team: entry.team,
      capNumber: entry.capNumber,
      isGoalkeeper: entry.isGoalkeeper,
      label: `WaterPoloAthlete_${entry.id}`,
    });

    // Position-authentic swim speeds (drivers fastest, center forward strongest anchor)
    const speedVariance =
      entry.position === 'driver_left' || entry.position === 'driver_right'
        ? 2.48
        : entry.position === 'center_forward' || entry.position === 'center_defender'
          ? 2.22
          : 2.38;

    this.physics = new SwimmingPhysics(entry.homeX, entry.homeZ, entry.initialYaw, speedVariance);
    this.animation = new PlayerAnimation(phaseOffset);
    this.waterInteraction = new WaterInteraction(registry, sharedAssets, 4);
    this.goalkeeperAI = entry.isGoalkeeper ? new GoalkeeperAI(entry.team) : null;
    this.stealSystem = entry.isGoalkeeper ? null : new StealSystem(entry.team, entry.capNumber * 1.73);
    this.gkX = entry.homeX;
    this.gkZ = entry.homeZ;
    this.aiState = entry.isGoalkeeper ? 'Goalkeeping' : 'Positioning';
    this.tacticalState = entry.isGoalkeeper ? 'GOALKEEPER_DEFEND' : 'HOLD_POSITION';

    this.group.add(this.model.group);
    this.group.add(this.waterInteraction.group);

    this.agentView = {
      id: entry.id,
      team: entry.team,
      position: entry.position,
      capNumber: entry.capNumber,
      isHuman: false,
      isGoalkeeper: entry.isGoalkeeper,
      x: entry.homeX,
      z: entry.homeZ,
      yaw: entry.initialYaw,
      vx: 0,
      vz: 0,
      swimState: 'treading',
      aiState: this.aiState,
      tacticalState: this.tacticalState,
      hasBall: false,
      applyOffset: (dx: number, dz: number) => this.applyOffset(dx, dz),
    };
  }

  public getRightHandSocket(): THREE.Group {
    return this.model.joints.rightHandSocket;
  }

  public getSnapshot(): SwimPhysicsSnapshot {
    return this.physics.getSnapshot();
  }

  public setHumanActive(isHuman: boolean): void {
    this.agentView.isHuman = isHuman;
  }

  public emitStealSplash(intensity: number): void {
    const snap = this.physics.getSnapshot();
    this.waterInteraction.emitBurst(snap.x, snap.z, this.model.joints.root.position.y, intensity);
  }

  public applyStealImpulse(targetSpeed: number): void {
    this.physics.applyVelocityImpulse(targetSpeed);
  }

  public setDetailLOD(highDetail: boolean): void {
    this.model.setDetailLOD(highDetail);
  }

  public getTacticalState(): TacticalAIState {
    return this.tacticalState;
  }

  public setHasBall(held: boolean): void {
    this.hasBall = held;
    this.prepareTimer = 0;
    this.carrierPivotTimer = 0;
    if (held) {
      this.holdTimer = 0;
      this.nextShotEvalTime = POSSESSION_TIMING_CONFIG.minSettleSeconds;
      if (this.entry.isGoalkeeper) {
        this.nextPassEvalTime = POSSESSION_TIMING_CONFIG.goalkeeperSettleSeconds;
      } else if (this.entry.position === 'center_forward') {
        this.nextPassEvalTime = POSSESSION_TIMING_CONFIG.normalEvalMinSeconds;
      } else if (this.entry.position === 'center_defender') {
        this.nextPassEvalTime = 2.35;
      } else {
        this.nextPassEvalTime = 2.2 + (this.entry.capNumber % 3) * 0.25;
      }
      this.tacticalState = 'HOLDING_BALL';
      this.actionTargetAgentId = null;
    } else {
      this.pickupCooldown = 0.85;
      if (this.tacticalState === 'HOLDING_BALL' || this.tacticalState === 'PREPARE_SHOT' || this.tacticalState === 'PREPARE_PASS') {
        this.tacticalState = this.goalkeeperAI ? 'GOALKEEPER_DEFEND' : 'HOLD_POSITION';
      }
    }
  }

  public isHoldingBall(): boolean {
    return this.hasBall;
  }

  public cancelBallActions(): void {
    this.pickupAnim.cancel();
    this.shootingAnim.cancel();
    this.passingAnim.cancel();
    this.resetSteal();
    this.prepareTimer = 0;
    this.dislodgedTimer = 0;
    this.ballPose.kind = this.hasBall ? 'holding' : 'none';
    this.ballPose.progress = this.hasBall ? 1 : 0;
  }

  public resetToHome(): void {
    this.hasBall = false;
    this.cancelBallActions();
    this.holdTimer = 0;
    this.pickupCooldown = 0;
    this.shootCooldown = 1.4;
    this.passCooldown = 0.7;
    this.actionTargetAgentId = null;
    this.targetX = this.entry.homeX;
    this.targetZ = this.entry.homeZ;
    this.smoothTargetX = this.entry.homeX;
    this.smoothTargetZ = this.entry.homeZ;
    this.gkX = this.entry.homeX;
    this.gkZ = this.entry.homeZ;
    this.gkVx = 0;
    this.gkVz = 0;
    this.physics.reset(this.entry.homeX, this.entry.homeZ, this.entry.initialYaw);
    this.model.joints.root.position.set(this.entry.homeX, 0, this.entry.homeZ);
    this.model.joints.root.rotation.set(0, this.entry.initialYaw, 0);
    this.syncAgentView();
  }

  public resetSteal(): void {
    this.stealSystem?.reset();
    this.stealReactionAccum = 0;
    this.stealDecisionCooldown = 0;
    this.stealBurstFired = false;
    this.lastStealResult = null;
    this.ballPose.jumpLift = 0;
    this.ballPose.ikTargetWorld = null;
    this.ballPose.ikWeight = 0;
  }

  public getLastStealResult(): StealUpdateResult | null {
    return this.lastStealResult;
  }

  public isStealBusy(): boolean {
    return this.stealSystem?.isBusy() ?? false;
  }

  /**
   * Plays a visible startled recoil after the ball is physically dislodged from this athlete's hand.
   * Sets a brief pickup lockout so the ball bounces freely into the water before the opponent can contest it.
   */
  public triggerDislodgedReaction(recoilDuration = 0.55, pickupLockout = 0.68): void {
    this.hasBall = false;
    this.pickupAnim.cancel();
    this.shootingAnim.cancel();
    this.passingAnim.cancel();
    this.prepareTimer = 0;
    this.actionTargetAgentId = null;
    this.pickupCooldown = Math.max(this.pickupCooldown, pickupLockout);
    this.dislodgedDuration = Math.max(0.25, recoilDuration);
    this.dislodgedTimer = this.dislodgedDuration;
    this.aiState = this.goalkeeperAI ? 'Goalkeeping' : 'ReceivingBall';
    this.tacticalState = this.goalkeeperAI ? 'GOALKEEPER_DEFEND' : 'APPROACH_BALL';
    this.ballPose.kind = 'dislodged';
    this.ballPose.progress = 0;
  }

  public isDislodged(): boolean {
    return this.dislodgedTimer > 0;
  }

  /**
   * Notifies the AI ball carrier that an opposing defender has initiated an active
   * jumping steal approach nearby so the carrier reacts naturally by angling away
   * to shield the ball (without teleporting or dropping possession automatically).
   */
  public notifyStealThreat(stealerX: number, stealerZ: number): void {
    this.stealThreatX = stealerX;
    this.stealThreatZ = stealerZ;
    this.stealThreatTimer = 0.35;
  }

  public applyOffset(dx: number, dz: number): void {
    if (this.goalkeeperAI) {
      this.gkX += dx;
      this.gkZ += dz;
      const tmp = { x: this.gkX, z: this.gkZ };
      this.goalkeeperAI.clampCreasePosition(tmp);
      this.gkX = tmp.x;
      this.gkZ = tmp.z;
      this.model.joints.root.position.x = this.gkX;
      this.model.joints.root.position.z = this.gkZ;
      this.agentView.x = this.gkX;
      this.agentView.z = this.gkZ;
      return;
    }
    this.physics.applyExternalOffset(dx, dz);
    const snap = this.physics.getSnapshot();
    this.model.joints.root.position.x = snap.x;
    this.model.joints.root.position.z = snap.z;
    this.agentView.x = snap.x;
    this.agentView.z = snap.z;
  }

  public syncAgentView(): PlayerAgentView {
    if (this.goalkeeperAI) {
      this.agentView.x = this.gkX;
      this.agentView.z = this.gkZ;
      this.agentView.vx = this.gkVx;
      this.agentView.vz = this.gkVz;
      this.agentView.yaw = this.model.joints.root.rotation.y;
      this.agentView.swimState = Math.hypot(this.gkVx, this.gkVz) > 0.25 ? 'swimming' : 'treading';
    } else {
      const snap = this.physics.getSnapshot();
      this.agentView.x = snap.x;
      this.agentView.z = snap.z;
      this.agentView.yaw = snap.yaw;
      this.agentView.vx = snap.vx;
      this.agentView.vz = snap.vz;
      this.agentView.swimState = snap.state;
    }
    this.agentView.aiState = this.aiState;
    this.agentView.tacticalState = this.tacticalState;
    this.agentView.hasBall = this.hasBall;
    return this.agentView;
  }

  private steerToward(
    myX: number,
    myZ: number,
    myYaw: number,
    targetX: number,
    targetZ: number,
    faceX: number,
    faceZ: number,
    arriveRadius: number,
  ): void {
    const dx = targetX - myX;
    const dz = targetZ - myZ;
    const dist = Math.hypot(dx, dz);

    if (dist <= arriveRadius) {
      // Arrived: tread water smoothly and turn to face ball/goal without orbiting
      const fdx = faceX - myX;
      const fdz = faceZ - myZ;
      if (Math.hypot(fdx, fdz) > 0.2) {
        const desiredYaw = Math.atan2(fdx, fdz);
        const diff = normalizeAngle(desiredYaw - myYaw);
        this.input.forward = 0;
        this.input.turn = THREE.MathUtils.clamp(diff * 2.1, -1, 1);
        this.input.tread = Math.abs(diff) < 0.16;
      } else {
        this.input.forward = 0;
        this.input.turn = 0;
        this.input.tread = true;
      }
      return;
    }

    const desiredYaw = Math.atan2(dx, dz);
    const diff = normalizeAngle(desiredYaw - myYaw);
    this.input.turn = THREE.MathUtils.clamp(diff * 2.35, -1, 1);
    const alignment = Math.cos(diff);
    const speedFactor = THREE.MathUtils.clamp(dist / 2.2, 0.34, 1.0);
    this.input.forward = alignment > 0.18 ? alignment * speedFactor : 0;
    this.input.tread = false;
  }

  public update(
    deltaSeconds: number,
    elapsedSeconds: number,
    ball: BallContext,
    allAgents: readonly PlayerAgentView[],
    coordinator: TeamCoordinator,
    getWaveHeightAt: (x: number, z: number) => number,
    callbacks: AIActionCallbacks,
    isActivePlay: boolean,
    kickoffOverride?: AIKickoffOverride | null,
    celebrationPose?: 'celebrate' | 'disappointed' | null,
    humanOverride?: { input: SwimInput; ballPose: BallPoseInput } | null,
  ): void {
    const dt = Math.min(deltaSeconds, 0.05);
    this.shootCooldown = Math.max(0, this.shootCooldown - dt);
    this.passCooldown = Math.max(0, this.passCooldown - dt);
    this.pickupCooldown = Math.max(0, this.pickupCooldown - dt);
    this.carrierPivotTimer = Math.max(0, this.carrierPivotTimer - dt);
    this.dislodgedTimer = Math.max(0, this.dislodgedTimer - dt);
    this.stealThreatTimer = Math.max(0, this.stealThreatTimer - dt);
    this.stealDecisionCooldown = Math.max(0, this.stealDecisionCooldown - dt);

    if (humanOverride && !this.goalkeeperAI) {
      this.agentView.isHuman = true;
      this.aiState = this.hasBall ? 'Attacking' : 'Swimming';
      const snap = this.physics.update(dt, humanOverride.input);
      const waveY = getWaveHeightAt(snap.x, snap.z);
      this.animation.update(this.model.joints, snap, waveY, dt, humanOverride.ballPose);
      this.waterInteraction.update(snap, waveY, elapsedSeconds, dt);
      this.group.updateMatrixWorld(true);
      this.syncAgentView();
      return;
    }

    this.agentView.isHuman = false;
    this.input.sprint = false;

    const order = coordinator.getOrder(this.entry.id);
    if (order) {
      this.ballAwarenessDist = order.ballDist;
      this.opponentAwarenessDist = order.nearestOpponentDist;
      this.markedOpponentId = order.markedOpponentId;
      this.movementPriority = order.priority;
    }

    this.ballPose.jumpLift = 0;
    this.ballPose.ikTargetWorld = null;
    this.ballPose.ikWeight = 0;

    // -------------------------------------------------------------------------
    // STEP 1: Advance active ball animations (shared across field & goalkeeper)
    // -------------------------------------------------------------------------
    let pendingAttach = false;
    let pendingShootRelease = false;
    let pendingPassRelease = false;
    let pickupCompletedThisFrame = false;

    if (celebrationPose) {
      this.pickupAnim.cancel();
      this.shootingAnim.cancel();
      this.passingAnim.cancel();
      this.resetSteal();
      this.prepareTimer = 0;
      this.ballPose.kind = celebrationPose;
      this.ballPose.progress = 1;
    } else if (this.pickupAnim.isActive()) {
      const res = this.pickupAnim.update(dt);
      this.ballPose.kind = 'pickup';
      this.ballPose.progress = res.progress;
      this.tacticalState = 'COLLECT_BALL';
      pendingAttach = res.justAttached;
      if (res.completed) {
        pickupCompletedThisFrame = true;
        if (!this.hasBall) {
          this.aiState = this.goalkeeperAI ? 'Goalkeeping' : 'Positioning';
          this.tacticalState = this.goalkeeperAI ? 'GOALKEEPER_DEFEND' : 'HOLD_POSITION';
        }
      }
    } else if (this.shootingAnim.isActive()) {
      const res = this.shootingAnim.update(dt);
      this.ballPose.kind = 'shooting';
      this.ballPose.progress = res.progress;
      this.tacticalState = 'SHOOT';
      pendingShootRelease = res.justReleased;
      if (res.completed) {
        this.aiState = this.goalkeeperAI ? 'Goalkeeping' : 'Positioning';
        this.tacticalState = this.goalkeeperAI ? 'GOALKEEPER_DEFEND' : 'RETURN_TO_POSITION';
      }
    } else if (this.passingAnim.isActive()) {
      const res = this.passingAnim.update(dt);
      this.ballPose.kind = 'passing';
      this.ballPose.progress = res.progress;
      this.tacticalState = 'PASS';
      pendingPassRelease = res.justReleased;
      if (res.completed) {
        this.aiState = this.goalkeeperAI ? 'Goalkeeping' : 'Positioning';
        this.tacticalState = this.goalkeeperAI ? 'GOALKEEPER_DEFEND' : 'HOLD_POSITION';
      }
    } else if (this.dislodgedTimer > 0) {
      this.ballPose.kind = 'dislodged';
      this.ballPose.progress = 1 - this.dislodgedTimer / Math.max(0.01, this.dislodgedDuration);
    } else {
      this.ballPose.kind = this.hasBall ? 'holding' : 'none';
      this.ballPose.progress = this.hasBall ? 1 : 0;
    }

    // -------------------------------------------------------------------------
    // STEP 2: Goalkeeper branch (independent smooth lateral tracking & outlets)
    // -------------------------------------------------------------------------
    if (this.goalkeeperAI) {
      this.aiState = this.passingAnim.isActive() ? 'PassingBall' : 'Goalkeeping';
      const adaptive = coordinator.getAdaptiveSnapshot();
      const decision = celebrationPose
        ? {
            targetX: this.gkX,
            targetZ: this.gkZ,
            maxMoveSpeed: 0,
            poseKind: celebrationPose,
            poseProgress: 1,
            wantsPickup: false,
          }
        : this.goalkeeperAI.update(
            dt,
            this.gkX,
            this.gkZ,
            ball,
            this.hasBall,
            this.pickupCooldown,
            adaptive.hotShotZ,
            adaptive.hotShotBias,
          );

      // Goalkeeper outlet decision flow: HOLDING_BALL -> EVALUATE_PASS -> PREPARE_PASS -> PASS
      if (!celebrationPose && isActivePlay && this.hasBall && !this.passingAnim.isActive()) {
        this.holdTimer += dt;
        if (this.tacticalState === 'PREPARE_PASS') {
          this.prepareTimer -= dt;
          if (this.prepareTimer <= 0) {
            this.passingAnim.start();
            this.aiState = 'PassingBall';
            this.tacticalState = 'PASS';
          }
        } else if (this.holdTimer >= this.nextPassEvalTime && this.passCooldown <= 0) {
          this.tacticalState = 'EVALUATE_PASS';
          const passEval = coordinator.evaluatePassOptions(
            this.agentView,
            allAgents,
            elapsedSeconds,
            this.holdTimer,
          );
          if (passEval.target) {
            this.actionTargetX = THREE.MathUtils.clamp(passEval.target.x + passEval.target.vx * 0.36, -10.8, 10.8);
            this.actionTargetZ = THREE.MathUtils.clamp(passEval.target.z + passEval.target.vz * 0.36, -8.45, 8.45);
            this.actionTargetAgentId = passEval.target.id;
            this.passCooldown = 1.85;
            this.prepareTimer = POSSESSION_TIMING_CONFIG.preparePassSeconds;
            this.tacticalState = 'PREPARE_PASS';
          } else {
            this.tacticalState = 'HOLDING_BALL';
            this.nextPassEvalTime = this.holdTimer + POSSESSION_TIMING_CONFIG.reEvalIntervalSeconds;
          }
        } else {
          this.tacticalState = 'HOLDING_BALL';
        }
      } else if (!this.passingAnim.isActive() && !this.pickupAnim.isActive()) {
        this.tacticalState = 'GOALKEEPER_DEFEND';
      }

      if (!celebrationPose && isActivePlay && !kickoffOverride && decision.wantsPickup && !this.pickupAnim.isActive()) {
        if (callbacks.requestPickup(this.entry.id)) {
          this.pickupAnim.start();
          this.aiState = 'ReceivingBall';
          this.tacticalState = 'COLLECT_BALL';
        }
      }

      const prevX = this.gkX;
      const prevZ = this.gkZ;
      const dx = decision.targetX - this.gkX;
      const dz = decision.targetZ - this.gkZ;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.02 && decision.maxMoveSpeed > 0) {
        const step = Math.min(dist, decision.maxMoveSpeed * dt);
        this.gkX += (dx / dist) * step;
        this.gkZ += (dz / dist) * step;
      }
      const clamped = { x: this.gkX, z: this.gkZ };
      this.goalkeeperAI.clampCreasePosition(clamped);
      this.gkX = clamped.x;
      this.gkZ = clamped.z;
      this.gkVx = dt > 0.0001 ? (this.gkX - prevX) / dt : 0;
      this.gkVz = dt > 0.0001 ? (this.gkZ - prevZ) / dt : 0;
      this.targetX = decision.targetX;
      this.targetZ = decision.targetZ;

      const faceTargetX = this.passingAnim.isActive() || this.tacticalState === 'PREPARE_PASS' ? this.actionTargetX : ball.x;
      const faceTargetZ = this.passingAnim.isActive() || this.tacticalState === 'PREPARE_PASS' ? this.actionTargetZ : ball.z;
      const targetYaw = Math.atan2(faceTargetX - this.gkX, faceTargetZ - this.gkZ);
      const curYaw = this.model.joints.root.rotation.y;
      const nextYaw = curYaw + normalizeAngle(targetYaw - curYaw) * Math.min(1, dt * 8.5);

      const gkSnap: SwimPhysicsSnapshot = {
        x: this.gkX,
        z: this.gkZ,
        yaw: nextYaw,
        vx: this.gkVx,
        vz: this.gkVz,
        speed: Math.hypot(this.gkVx, this.gkVz),
        forwardSpeed: 0,
        angularVelocity: 0,
        state: 'treading',
        disturbance: celebrationPose === 'celebrate' ? 0.65 : this.goalkeeperAI.isSaving() ? 0.78 : 0.34,
        bodyPitch: 0.04,
        turnBank: 0,
      };

      if (celebrationPose) {
        this.ballPose.kind = celebrationPose;
        this.ballPose.progress = 1;
      } else if (this.dislodgedTimer > 0) {
        this.ballPose.kind = 'dislodged';
        this.ballPose.progress = 1 - this.dislodgedTimer / Math.max(0.01, this.dislodgedDuration);
      } else if (!this.pickupAnim.isActive() && !this.passingAnim.isActive()) {
        this.ballPose.kind = decision.poseKind;
        this.ballPose.progress = decision.poseProgress;
      }

      const waveY = getWaveHeightAt(this.gkX, this.gkZ);
      this.animation.update(this.model.joints, gkSnap, waveY, dt, this.ballPose);
      this.waterInteraction.update(gkSnap, waveY, elapsedSeconds, dt);
    } else {
      // -----------------------------------------------------------------------
      // STEP 3: Structured Field Player Tactical Decision & Steal State Machine
      // -----------------------------------------------------------------------
      const snap = this.physics.getSnapshot();
      const oppGoalX = getOpponentGoalX(this.entry.team);
      const atkDir = getAttackDirectionX(this.entry.team);
      const skillProfile = coordinator.getSkillProfile();

      // Advance shared athletic StealSystem for AI field defenders
      let stealRes: StealUpdateResult | null = null;
      if (this.stealSystem) {
        const liveForSteal = isActivePlay && !celebrationPose && !kickoffOverride;
        if (
          liveForSteal &&
          this.stealSystem.getState() === 'NORMAL_SWIMMING' &&
          !this.hasBall &&
          !this.pickupAnim.isActive() &&
          this.dislodgedTimer <= 0 &&
          this.stealDecisionCooldown <= 0
        ) {
          const stealEval = coordinator.evaluateStealOpportunity(this.agentView, allAgents, ball, true);
          if (stealEval.shouldSteal && stealEval.targetCarrierId) {
            this.stealReactionAccum += dt;
            if (this.stealReactionAccum >= skillProfile.reactionDelaySeconds) {
              let targetCarrier: PlayerAgentView | null = null;
              for (let i = 0; i < allAgents.length; i++) {
                if (allAgents[i].id === stealEval.targetCarrierId) {
                  targetCarrier = allAgents[i];
                  break;
                }
              }
              if (
                targetCarrier &&
                this.stealSystem.triggerAttempt({
                  isLivePlay: true,
                  stealerHasBall: this.hasBall,
                  carrierTeam: ball.possession,
                  carrierId: targetCarrier.id,
                  stealerX: snap.x,
                  stealerZ: snap.z,
                  carrierX: targetCarrier.x,
                  carrierZ: targetCarrier.z,
                })
              ) {
                coordinator.notifyTeamStealStarted(this.entry.id, skillProfile.teamStealCooldown);
                this.stealBurstFired = false;
                this.stealReactionAccum = 0;
              }
            }
          } else {
            this.stealReactionAccum = Math.max(0, this.stealReactionAccum - dt * 2.5);
          }
        } else {
          this.stealReactionAccum = 0;
        }

        const prevStealState = this.stealSystem.getState();
        let activeCarrier: PlayerAgentView | null = null;
        if (ball.carrierId) {
          for (let i = 0; i < allAgents.length; i++) {
            if (allAgents[i].id === ball.carrierId) {
              activeCarrier = allAgents[i];
              break;
            }
          }
        }

        this.model.joints.rightHandSocket.updateWorldMatrix(true, false);
        this._stealerHandWorld.setFromMatrixPosition(this.model.joints.rightHandSocket.matrixWorld);
        this._ballWorldVec.set(ball.x, ball.y, ball.z);

        stealRes = this.stealSystem.update({
          dt,
          isLivePlay: liveForSteal,
          stealerHasBall: this.hasBall,
          carrierTeam: ball.possession,
          carrierId: ball.carrierId,
          ballX: ball.x,
          ballY: ball.y,
          ballZ: ball.z,
          stealerX: snap.x,
          stealerZ: snap.z,
          stealerYaw: snap.yaw,
          stealerVx: snap.vx,
          stealerVz: snap.vz,
          stealerHandWorld: this._stealerHandWorld,
          ballWorld: this._ballWorldVec,
          carrierX: activeCarrier ? activeCarrier.x : null,
          carrierZ: activeCarrier ? activeCarrier.z : null,
          carrierYaw: activeCarrier ? activeCarrier.yaw : null,
          isStealerPickupActive: this.pickupAnim.isActive(),
          stealerPickupCompleted: pickupCompletedThisFrame,
          stealerJustAttached: pendingAttach,
          handAimJitterMeters: skillProfile.handAimJitterMeters,
          recoveryQuickness: skillProfile.recoveryQuickness,
        });
        this.lastStealResult = stealRes;

        if (stealRes.justJumped) {
          if (!this.stealBurstFired && activeCarrier) {
            this.stealBurstFired = true;
            const gap = Math.hypot(activeCarrier.x - snap.x, activeCarrier.z - snap.z);
            if (gap > 1.32) {
              const burst = STEAL_CONFIG.approachBurstSpeed * skillProfile.approachSpeedScale;
              this.physics.applyVelocityImpulse(burst);
            }
          }
          callbacks.onStealJump?.(this.entry.id);
        }

        if (stealRes.justLandedInWater) {
          callbacks.onStealLand?.(this.entry.id);
        }

        if (stealRes.foulTriggered) {
          this.stealDecisionCooldown = Math.max(this.stealDecisionCooldown, skillProfile.stealAttemptCooldown);
          coordinator.notifyTeamStealEnded(this.entry.id);
          callbacks.onStealFoul?.(this.entry.id, this.entry.team, stealRes.foulTriggered);
        }

        if (stealRes.justDislodged) {
          coordinator.notifyTeamStealEnded(this.entry.id);
          callbacks.onStealDislodged?.(this.entry.id, stealRes.dislodgedCarrierId, stealRes.knockVelocity);
        }

        if (stealRes.state === 'STEAL_FAILED' && prevStealState !== 'STEAL_FAILED') {
          this.stealDecisionCooldown = Math.max(this.stealDecisionCooldown, skillProfile.stealAttemptCooldown);
          coordinator.notifyTeamStealEnded(this.entry.id);
        }

        if (stealRes.state === 'NORMAL_SWIMMING' && prevStealState !== 'NORMAL_SWIMMING') {
          coordinator.notifyTeamStealEnded(this.entry.id);
        }

        if (
          stealRes.wantsStartRecoveryPickup &&
          this.pickupCooldown <= 0 &&
          !this.pickupAnim.isActive() &&
          !this.hasBall &&
          callbacks.requestPickup(this.entry.id)
        ) {
          this.pickupAnim.start(STEAL_CONFIG.recoveryPickupDuration);
          this.aiState = 'ReceivingBall';
          this.tacticalState = 'COLLECT_BALL';
        }

        if (this.stealSystem.isAttemptInFlight() && stealRes.targetCarrierId) {
          callbacks.onStealThreat?.(this.entry.id, stealRes.targetCarrierId, snap.x, snap.z);
        }
      }

      if (celebrationPose) {
        this.aiState = 'Idle';
        this.tacticalState = 'HOLD_POSITION';
        this.steerToward(snap.x, snap.z, snap.yaw, snap.x, snap.z, 0, 0, 0.2);
      } else if (kickoffOverride) {
        this.targetX = kickoffOverride.targetX;
        this.targetZ = kickoffOverride.targetZ;
        this.smoothTargetX = kickoffOverride.targetX;
        this.smoothTargetZ = kickoffOverride.targetZ;
        if (kickoffOverride.mode === 'lineup') {
          const distToLine = Math.hypot(kickoffOverride.targetX - snap.x, kickoffOverride.targetZ - snap.z);
          this.aiState = distToLine > 0.65 ? 'Swimming' : 'Positioning';
          this.tacticalState = distToLine > 0.65 ? 'RETURN_TO_POSITION' : 'HOLD_POSITION';
          this.steerToward(
            snap.x,
            snap.z,
            snap.yaw,
            kickoffOverride.targetX,
            kickoffOverride.targetZ,
            kickoffOverride.faceX,
            kickoffOverride.faceZ,
            0.42,
          );
        } else {
          // Sprint aggressively to center ball immediately after referee whistle
          const distToBall = Math.hypot(ball.x - snap.x, ball.z - snap.z);
          this.aiState = 'ReceivingBall';
          this.tacticalState = distToBall <= 2.35 ? 'APPROACH_BALL' : 'INTERCEPT_BALL';
          this.steerToward(
            snap.x,
            snap.z,
            snap.yaw,
            kickoffOverride.targetX,
            kickoffOverride.targetZ,
            kickoffOverride.faceX,
            kickoffOverride.faceZ,
            0.35,
          );
          this.input.sprint = true;
          if (this.pickupCooldown <= 0 && distToBall <= 2.15 && ball.y < 0.9 && callbacks.requestPickup(this.entry.id)) {
            this.pickupAnim.start();
            this.tacticalState = 'COLLECT_BALL';
          }
        }
      } else if (!isActivePlay) {
        this.prepareTimer = 0;
        this.aiState = 'Idle';
        this.tacticalState = 'HOLD_POSITION';
        this.targetX = order ? order.targetX : this.entry.homeX;
        this.targetZ = order ? order.targetZ : this.entry.homeZ;
        this.smoothTargetX = THREE.MathUtils.damp(this.smoothTargetX, this.targetX, 5.0, dt);
        this.smoothTargetZ = THREE.MathUtils.damp(this.smoothTargetZ, this.targetZ, 5.0, dt);
        this.steerToward(snap.x, snap.z, snap.yaw, this.smoothTargetX, this.smoothTargetZ, ball.x, ball.z, 0.45);
      } else if (this.shootingAnim.isActive()) {
        this.aiState = 'Shooting';
        this.tacticalState = 'SHOOT';
        this.steerToward(snap.x, snap.z, snap.yaw, snap.x, snap.z, this.actionTargetX, this.actionTargetZ, 0.05);
      } else if (this.passingAnim.isActive()) {
        this.aiState = 'PassingBall';
        this.tacticalState = 'PASS';
        this.steerToward(snap.x, snap.z, snap.yaw, snap.x, snap.z, this.actionTargetX, this.actionTargetZ, 0.05);
      } else if (this.dislodgedTimer > 0) {
        // Turn naturally toward the newly loose ball while recovering balance
        this.aiState = 'ReceivingBall';
        this.tacticalState = 'APPROACH_BALL';
        this.steerToward(snap.x, snap.z, snap.yaw, snap.x, snap.z, ball.x, ball.z, 0.05);
      } else if (this.pickupAnim.isActive()) {
        this.aiState = 'ReceivingBall';
        this.tacticalState = 'COLLECT_BALL';
        this.steerToward(snap.x, snap.z, snap.yaw, snap.x, snap.z, ball.x, ball.z, 0.05);
      } else if (stealRes && stealRes.wantsApproachSteer && stealRes.targetCarrierId) {
        // Active physical jump steal approach: drive toward exposed ball-side shoulder while facing ball
        let carrierObj: PlayerAgentView | null = null;
        for (let i = 0; i < allAgents.length; i++) {
          if (allAgents[i].id === stealRes.targetCarrierId) {
            carrierObj = allAgents[i];
            break;
          }
        }
        const ax = carrierObj ? carrierObj.x : ball.x;
        const az = carrierObj ? carrierObj.z : ball.z;
        this.aiState = 'Defending';
        this.tacticalState = 'DEFEND';
        this.steerToward(snap.x, snap.z, snap.yaw, ax, az, ball.x, ball.z, 1.18);
        this.ballPose.kind = 'steal_jump';
        this.ballPose.progress = stealRes.stateProgress;
        this.ballPose.jumpLift = stealRes.jumpLiftMeters;
        this.ballPose.ikTargetWorld = stealRes.ikTargetWorld;
        this.ballPose.ikWeight = stealRes.armExtensionWeight;
      } else if (stealRes && stealRes.wantsRecoverySwim) {
        // Loose-ball sprint recovery after dislodging
        const rx = THREE.MathUtils.clamp(ball.x + ball.vx * 0.24, -10.8, 10.8);
        const rz = THREE.MathUtils.clamp(ball.z + ball.vz * 0.24, -8.45, 8.45);
        this.aiState = 'ReceivingBall';
        this.tacticalState = 'APPROACH_BALL';
        this.steerToward(snap.x, snap.z, snap.yaw, rx, rz, ball.x, ball.z, 0.48);
      } else if (this.hasBall) {
        // Decision Priority 2: Player possesses the ball
        // HOLDING_BALL -> EVALUATE_SHOT -> PREPARE_SHOT -> SHOOT
        //              -> EVALUATE_PASS -> PREPARE_PASS -> PASS
        //              -> HOLDING_BALL (pressure pivot / reposition / wait for clean lane)
        this.holdTimer += dt;

        if (this.tacticalState === 'PREPARE_SHOT') {
          this.prepareTimer -= dt;
          this.aiState = 'Shooting';
          this.steerToward(snap.x, snap.z, snap.yaw, snap.x, snap.z, this.actionTargetX, this.actionTargetZ, 0.05);
          if (this.prepareTimer <= 0) {
            this.shootingAnim.start(this.actionTargetPower);
            this.tacticalState = 'SHOOT';
          }
        } else if (this.tacticalState === 'PREPARE_PASS') {
          this.prepareTimer -= dt;
          this.aiState = 'PassingBall';
          this.steerToward(snap.x, snap.z, snap.yaw, snap.x, snap.z, this.actionTargetX, this.actionTargetZ, 0.05);
          if (this.prepareTimer <= 0) {
            this.passingAnim.start();
            this.tacticalState = 'PASS';
          }
        } else {
          let committedAction = false;

          if (this.holdTimer >= this.nextShotEvalTime) {
            this.tacticalState = 'EVALUATE_SHOT';
            const shotEval = coordinator.evaluateShotOpportunity(this.agentView, allAgents);
            if (shotEval.shouldShoot && this.shootCooldown <= 0) {
              this.actionTargetX = shotEval.targetX;
              this.actionTargetY = shotEval.targetY;
              this.actionTargetZ = shotEval.targetZ;
              this.actionTargetPower = shotEval.recommendedPower;
              this.shootCooldown = 2.6 + (this.entry.capNumber % 3) * 0.4;
              this.prepareTimer = POSSESSION_TIMING_CONFIG.prepareShotSeconds;
              this.tacticalState = 'PREPARE_SHOT';
              this.aiState = 'Shooting';
              this.steerToward(snap.x, snap.z, snap.yaw, snap.x, snap.z, this.actionTargetX, this.actionTargetZ, 0.05);
              committedAction = true;
            } else {
              this.nextShotEvalTime = this.holdTimer + POSSESSION_TIMING_CONFIG.reEvalIntervalSeconds;
            }
          }

          if (
            !committedAction &&
            this.holdTimer >= this.nextPassEvalTime &&
            this.passCooldown <= 0 &&
            coordinator.canTeamPass(elapsedSeconds)
          ) {
            const underHeavyPressure = this.opponentAwarenessDist < 2.25;
            const readiness = coordinator.getTeammateReadinessFraction(this.entry.id);
            const waitForFormation =
              readiness < 0.5 &&
              !underHeavyPressure &&
              this.holdTimer < POSSESSION_TIMING_CONFIG.maxEvalWindowSeconds;

            if (waitForFormation) {
              this.nextPassEvalTime = this.holdTimer + POSSESSION_TIMING_CONFIG.reEvalIntervalSeconds;
            } else {
              this.tacticalState = 'EVALUATE_PASS';
              const passEval = coordinator.evaluatePassOptions(
                this.agentView,
                allAgents,
                elapsedSeconds,
                this.holdTimer,
              );
              if (passEval.target) {
                // Lead moving teammates cleanly along their swim trajectory
                this.actionTargetX = THREE.MathUtils.clamp(passEval.target.x + passEval.target.vx * 0.36, -10.8, 10.8);
                this.actionTargetZ = THREE.MathUtils.clamp(passEval.target.z + passEval.target.vz * 0.36, -8.45, 8.45);
                this.actionTargetAgentId = passEval.target.id;
                this.passCooldown = POSSESSION_TIMING_CONFIG.minTeamPassIntervalSeconds;
                this.prepareTimer = POSSESSION_TIMING_CONFIG.preparePassSeconds;
                this.tacticalState = 'PREPARE_PASS';
                this.aiState = 'PassingBall';
                this.steerToward(snap.x, snap.z, snap.yaw, this.actionTargetX, this.actionTargetZ, this.actionTargetX, this.actionTargetZ, 0.05);
                committedAction = true;
              } else {
                this.nextPassEvalTime = this.holdTimer + POSSESSION_TIMING_CONFIG.reEvalIntervalSeconds;
              }
            }
          }

          if (!committedAction) {
            // Raising & holding ball visibly above water while reading pool or pivoting cleanly away from pressure
            this.tacticalState = 'HOLDING_BALL';
            this.aiState = 'Attacking';
            let advX = oppGoalX - atkDir * 5.6;
            let advZ = THREE.MathUtils.clamp(snap.z * 0.78, -5.4, 5.4);
            let faceTargetX = oppGoalX;
            let faceTargetZ = 0;

            if (this.stealThreatTimer > 0) {
              // Phase 12 defensive shield reaction: angle right shoulder away from approaching stealer
              const awayX = snap.x - this.stealThreatX;
              const awayZ = snap.z - this.stealThreatZ;
              const awayLen = Math.hypot(awayX, awayZ);
              if (awayLen > 0.05) {
                const nx = awayX / awayLen;
                const nz = awayZ / awayLen;
                advX = snap.x + nx * 0.85;
                advZ = snap.z + nz * 0.85;
                faceTargetX = snap.x - nz * 3.0 + nx * 1.4;
                faceTargetZ = snap.z + nx * 3.0 + nz * 1.4;
              }
            } else {
              // Pressure evasion with hysteresis commit so carrier never twitches side-to-side
              if (this.carrierPivotTimer > 0) {
                advX = this.pivotTargetX;
                advZ = this.pivotTargetZ;
              } else {
                let nearestOpp: PlayerAgentView | null = null;
                let nearestDist = 2.65;
                for (let j = 0; j < allAgents.length; j++) {
                  const o = allAgents[j];
                  if (o.team === this.entry.team || o.isGoalkeeper) continue;
                  const od = Math.hypot(o.x - snap.x, o.z - snap.z);
                  if (od < nearestDist) {
                    nearestDist = od;
                    nearestOpp = o;
                  }
                }
                if (nearestOpp) {
                  const awayX = snap.x - nearestOpp.x;
                  const awayZ = snap.z - nearestOpp.z;
                  const len = Math.max(0.25, Math.hypot(awayX, awayZ));
                  const nx = awayX / len;
                  const nz = awayZ / len;
                  this.pivotTargetX = THREE.MathUtils.clamp(snap.x + nx * 1.85 + atkDir * 0.75, -10.0, 10.0);
                  this.pivotTargetZ = THREE.MathUtils.clamp(snap.z + nz * 2.1, -6.2, 6.2);
                  this.carrierPivotTimer = 0.9;
                  advX = this.pivotTargetX;
                  advZ = this.pivotTargetZ;
                }
              }
            }

            this.targetX = advX;
            this.targetZ = advZ;
            this.steerToward(snap.x, snap.z, snap.yaw, advX, advZ, faceTargetX, faceTargetZ, 0.95);
          }
        }
      } else if (order) {
        this.targetX = order.targetX;
        this.targetZ = order.targetZ;
        // Exponential smoothing keeps target transitions fluid (zero jitter or teleporting)
        const smoothRate = order.mode === 'chase' || order.mode === 'press' ? 9.0 : 4.2;
        this.smoothTargetX = THREE.MathUtils.damp(this.smoothTargetX, this.targetX, smoothRate, dt);
        this.smoothTargetZ = THREE.MathUtils.damp(this.smoothTargetZ, this.targetZ, smoothRate, dt);

        const distToTarget = Math.hypot(this.smoothTargetX - snap.x, this.smoothTargetZ - snap.z);

        if (
          ball.intendedReceiverId === this.entry.id &&
          ball.possession === 'none' &&
          ball.elapsedSeconds - ball.lastPassTime < 3.2
        ) {
          // Receiver anticipation: turn smoothly & track incoming pass catch zone
          const distToBall = Math.hypot(ball.x - snap.x, ball.z - snap.z);
          const catchX = THREE.MathUtils.clamp(ball.x + ball.vx * 0.28, -10.8, 10.8);
          const catchZ = THREE.MathUtils.clamp(ball.z + ball.vz * 0.28, -8.45, 8.45);
          this.aiState = 'ReceivingBall';
          this.tacticalState = distToBall <= 2.75 ? 'APPROACH_BALL' : 'INTERCEPT_BALL';
          this.steerToward(snap.x, snap.z, snap.yaw, catchX, catchZ, ball.x, ball.z, 0.35);
          if (this.pickupCooldown <= 0 && distToBall <= 2.25 && ball.y < 1.0 && callbacks.requestPickup(this.entry.id)) {
            this.pickupAnim.start();
            this.tacticalState = 'COLLECT_BALL';
          }
        } else if (order.mode === 'chase') {
          // Decision Priority 1: ONLY the single designated interceptor pursues free ball
          const distToBall = Math.hypot(ball.x - snap.x, ball.z - snap.z);
          this.aiState = 'ReceivingBall';
          this.tacticalState = distToBall <= 2.75 ? 'APPROACH_BALL' : 'INTERCEPT_BALL';
          this.steerToward(
            snap.x,
            snap.z,
            snap.yaw,
            this.smoothTargetX,
            this.smoothTargetZ,
            ball.x,
            ball.z,
            order.arriveRadius,
          );
          this.input.sprint = distToBall > 2.2;
          if (this.pickupCooldown <= 0 && distToBall <= 2.25 && ball.y < 1.0 && callbacks.requestPickup(this.entry.id)) {
            this.pickupAnim.start();
            this.tacticalState = 'COLLECT_BALL';
          }
        } else if (order.mode === 'attack') {
          // Teammate support movement: open lanes without chasing carrier
          this.aiState = distToTarget > 1.0 ? 'Attacking' : 'Positioning';
          this.tacticalState = distToTarget > 0.9 ? 'SUPPORT_ATTACK' : 'HOLD_POSITION';
          this.steerToward(
            snap.x,
            snap.z,
            snap.yaw,
            this.smoothTargetX,
            this.smoothTargetZ,
            order.faceX,
            order.faceZ,
            order.arriveRadius,
          );
        } else if (order.mode === 'press') {
          // Decision Priority 3: Single primary presser applies goal-side pressure
          this.aiState = 'Defending';
          this.tacticalState = 'DEFEND';
          this.steerToward(
            snap.x,
            snap.z,
            snap.yaw,
            this.smoothTargetX,
            this.smoothTargetZ,
            order.faceX,
            order.faceZ,
            order.arriveRadius,
          );
        } else if (order.mode === 'mark') {
          this.aiState = distToTarget > 0.85 ? 'Defending' : 'Positioning';
          this.tacticalState = 'MARK_OPPONENT';
          this.steerToward(
            snap.x,
            snap.z,
            snap.yaw,
            this.smoothTargetX,
            this.smoothTargetZ,
            order.faceX,
            order.faceZ,
            order.arriveRadius,
          );
        } else if (order.mode === 'defense') {
          this.aiState = distToTarget > 0.9 ? 'Defending' : 'Positioning';
          this.tacticalState = distToTarget > 1.15 ? 'RETURN_TO_POSITION' : 'HOLD_POSITION';
          this.steerToward(
            snap.x,
            snap.z,
            snap.yaw,
            this.smoothTargetX,
            this.smoothTargetZ,
            order.faceX,
            order.faceZ,
            order.arriveRadius,
          );
        } else {
          // Neutral non-chaser: calmly maintain or return to tactical 3-3 position
          this.aiState = distToTarget > 0.9 ? 'Swimming' : 'Positioning';
          this.tacticalState = distToTarget > 1.15 ? 'RETURN_TO_POSITION' : 'HOLD_POSITION';
          this.steerToward(
            snap.x,
            snap.z,
            snap.yaw,
            this.smoothTargetX,
            this.smoothTargetZ,
            order.faceX,
            order.faceZ,
            order.arriveRadius,
          );
        }
      }

      // Apply post-dislodge / failed / foul steal poses smoothly while returning to formation
      if (
        !celebrationPose &&
        !this.pickupAnim.isActive() &&
        !this.shootingAnim.isActive() &&
        !this.passingAnim.isActive() &&
        this.dislodgedTimer <= 0 &&
        !this.hasBall &&
        stealRes
      ) {
        if (stealRes.state === 'BALL_DISLODGED' || stealRes.state === 'LOOSE_BALL') {
          this.ballPose.kind = 'steal_jump';
          this.ballPose.progress = stealRes.stateProgress;
          this.ballPose.jumpLift = stealRes.jumpLiftMeters;
          this.ballPose.ikTargetWorld = stealRes.ikTargetWorld;
          this.ballPose.ikWeight = stealRes.armExtensionWeight;
        } else if (stealRes.state === 'STEAL_FAILED' || stealRes.state === 'FOUL_INTERRUPTED') {
          this.ballPose.kind = 'steal_failed';
          this.ballPose.progress = stealRes.stateProgress;
          this.ballPose.jumpLift = stealRes.jumpLiftMeters;
        }
      }

      const nextSnap = this.physics.update(dt, this.input);
      const waveY = getWaveHeightAt(nextSnap.x, nextSnap.z);
      this.animation.update(this.model.joints, nextSnap, waveY, dt, this.ballPose);
      this.waterInteraction.update(nextSnap, waveY, elapsedSeconds, dt);
    }

    // -------------------------------------------------------------------------
    // STEP 4: Fire exact animation-synchronized hand attachment / release events
    // -------------------------------------------------------------------------
    this.group.updateMatrixWorld(true);
    if (pendingAttach) {
      callbacks.onAttachBall(this.entry.id);
    }
    if (pendingShootRelease) {
      callbacks.onReleaseShot(
        this.entry.id,
        this.actionTargetX,
        this.actionTargetY,
        this.actionTargetZ,
        this.actionTargetPower,
      );
    }
    if (pendingPassRelease) {
      const targetId = this.actionTargetAgentId;
      this.actionTargetAgentId = null;
      callbacks.onReleasePass(this.entry.id, this.actionTargetX, this.actionTargetZ, targetId);
    }
  }

  public getTeam(): TeamId {
    return this.entry.team;
  }
}
