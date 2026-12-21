import * as THREE from 'three';
import { ARENA_CONFIG } from '../config/ArenaConfig';
import type { BallPoseKind } from '../player/PlayerAnimation';
import { getOwnGoalX, type BallContext, type TeamId } from './TeamTypes';

export interface GoalkeeperDecision {
  targetX: number;
  targetZ: number;
  maxMoveSpeed: number;
  poseKind: BallPoseKind;
  poseProgress: number;
  wantsPickup: boolean;
}

/**
 * Advanced Water Polo Goalkeeper AI (Phase 13):
 * - Continuously tracks ball + attacker threat angle along the goal arc
 * - Adapts shading slightly toward observed opponent shooting zones
 * - Anticipates visibly coiled charged shots by widening stance & stepping out
 * - Includes realistic human reaction delay & lateral speed bounds so well-placed
 *   corner power shots can score while telegraphed/center shots are deflected
 * - Smoothly recovers back to balanced crease position after a save or wide shot
 */
export class GoalkeeperAI {
  public readonly team: TeamId;
  private readonly goalX: number;
  private readonly baseX: number;
  private readonly outDirX: 1 | -1;

  private saveTimer = 0;
  private saveDuration = 0.62;
  private savePose: BallPoseKind = 'gk_ready';
  private saveTargetZ = 0;

  // Realistic human reaction delay & post-save recovery timers
  private pendingReactionTimer = 0;
  private pendingSaveZ = 0;
  private pendingSavePose: BallPoseKind = 'gk_ready';
  private trackedShotFlightId = -1;
  private postSaveRecoveryTimer = 0;

  constructor(team: TeamId) {
    this.team = team;
    this.goalX = getOwnGoalX(team);
    this.outDirX = team === 'home' ? 1 : -1;
    this.baseX = this.goalX + this.outDirX * 1.08;
  }

  public isSaving(): boolean {
    return this.saveTimer > 0;
  }

  public update(
    dt: number,
    keeperX: number,
    keeperZ: number,
    ball: BallContext,
    hasBall: boolean,
    pickupCooldown: number,
    adaptiveShotZ = 0,
    adaptiveShotBias = 0,
  ): GoalkeeperDecision {
    this.postSaveRecoveryTimer = Math.max(0, this.postSaveRecoveryTimer - dt);

    if (this.saveTimer > 0) {
      this.saveTimer = Math.max(0, this.saveTimer - dt);
      if (this.saveTimer <= 0) {
        this.postSaveRecoveryTimer = 0.45;
      }
      const progress = 1 - this.saveTimer / this.saveDuration;
      return {
        targetX: this.baseX + this.outDirX * 0.14,
        targetZ: this.saveTargetZ,
        maxMoveSpeed: 3.25,
        poseKind: this.savePose,
        poseProgress: progress,
        wantsPickup: false,
      };
    }

    // Detect incoming shot heading toward our goal mouth
    const vxTowardGoal = ball.vx * -this.outDirX;
    if (!hasBall && ball.possession === 'none' && vxTowardGoal > 3.6) {
      const tToGoal = (this.goalX - ball.x) / ball.vx;
      if (tToGoal > 0.02 && tToGoal < 1.35) {
        const predZ = ball.z + ball.vz * tToGoal;
        const predY = ball.y + ball.vy * tToGoal - 0.5 * 9.81 * tToGoal * tToGoal;
        if (Math.abs(predZ) <= 2.45) {
          const shotSignature = Math.round(ball.lastThrowTime * 100);
          if (shotSignature !== this.trackedShotFlightId) {
            this.trackedShotFlightId = shotSignature;
            // Fast / cross-cage power shots impose a realistic 65-125ms human reaction delay
            const lateralShift = Math.abs(predZ - keeperZ);
            const speedFactor = THREE.MathUtils.clamp((ball.speed - 7.0) / 8.0, 0, 1);
            this.pendingReactionTimer = 0.045 + speedFactor * 0.055 + Math.min(0.035, lateralShift * 0.015);
            this.pendingSaveZ = THREE.MathUtils.clamp(predZ, -1.62, 1.62);
            const sideSign = this.team === 'home' ? -1 : 1;
            if (predY > 0.6 && Math.abs(this.pendingSaveZ - keeperZ) < 0.72) {
              this.pendingSavePose = 'save_high';
            } else {
              this.pendingSavePose = (this.pendingSaveZ - keeperZ) * sideSign > 0 ? 'save_left' : 'save_right';
            }
          }

          if (this.pendingReactionTimer > 0) {
            this.pendingReactionTimer = Math.max(0, this.pendingReactionTimer - dt);
            return {
              targetX: this.baseX + this.outDirX * 0.14,
              targetZ: keeperZ,
              maxMoveSpeed: 1.55,
              poseKind: 'gk_ready',
              poseProgress: 0,
              wantsPickup: false,
            };
          }

          this.saveTargetZ = this.pendingSaveZ;
          this.saveDuration = 0.62;
          this.saveTimer = this.saveDuration;
          this.savePose = this.pendingSavePose;

          return {
            targetX: this.baseX + this.outDirX * 0.14,
            targetZ: this.saveTargetZ,
            maxMoveSpeed: 3.25,
            poseKind: this.savePose,
            poseProgress: 0,
            wantsPickup: false,
          };
        }
      }
    } else {
      this.pendingReactionTimer = 0;
    }

    // Scoop up slow loose balls drifting close to the goal crease
    const distToBall = Math.hypot(ball.x - keeperX, ball.z - keeperZ);
    if (
      !hasBall &&
      ball.possession === 'none' &&
      ball.speed < 3.4 &&
      ball.y < 0.7 &&
      distToBall < 1.95 &&
      pickupCooldown <= 0
    ) {
      return {
        targetX: THREE.MathUtils.clamp(
          ball.x,
          Math.min(this.baseX - 0.35, this.baseX + 0.95),
          Math.max(this.baseX - 0.35, this.baseX + 0.95),
        ),
        targetZ: THREE.MathUtils.clamp(ball.z, -1.65, 1.65),
        maxMoveSpeed: 2.1,
        poseKind: 'gk_ready',
        poseProgress: 0,
        wantsPickup: distToBall <= 1.75,
      };
    }

    // Balanced recovery step back toward center immediately after diving
    if (this.postSaveRecoveryTimer > 0) {
      return {
        targetX: this.baseX + this.outDirX * 0.16,
        targetZ: THREE.MathUtils.clamp(ball.z * 0.32, -0.95, 0.95),
        maxMoveSpeed: 1.65,
        poseKind: 'gk_ready',
        poseProgress: 0,
        wantsPickup: false,
      };
    }

    // Positional angle coverage + charged-shot readiness + adaptive shot-zone shading
    const ballDistFromGoal = Math.abs(ball.x - this.goalX);
    const chargeStep = ball.carrierChargingShot && ball.possession !== this.team && ballDistFromGoal < 11.5 ? 0.22 : 0;
    const stepForward = THREE.MathUtils.clamp(1.0 - ballDistFromGoal / 12.0, 0, 1) * 0.52 + chargeStep;
    const baseAngleZ = THREE.MathUtils.clamp(ball.z * 0.52, -1.50, 1.50);
    const adaptiveZ = THREE.MathUtils.clamp(adaptiveShotZ * 0.85, -1.35, 1.35);
    const targetZ = THREE.MathUtils.clamp(
      THREE.MathUtils.lerp(baseAngleZ, adaptiveZ, THREE.MathUtils.clamp(adaptiveShotBias * 0.34, 0, 0.34)),
      -1.52,
      1.52,
    );
    const targetX = this.baseX + this.outDirX * stepForward;

    return {
      targetX,
      targetZ,
      maxMoveSpeed: ball.carrierChargingShot ? 2.15 : 1.80,
      poseKind: hasBall ? 'holding' : 'gk_ready',
      poseProgress: hasBall ? 1 : 0,
      wantsPickup: false,
    };
  }

  public tryDeflectShot(
    keeperX: number,
    keeperZ: number,
    ballPos: THREE.Vector3,
    ballVel: THREE.Vector3,
  ): boolean {
    return this.tryDeflectShotSwept(keeperX, keeperZ, ballPos, ballPos, ballVel);
  }

  /**
   * Continuous swept goalkeeper deflection test across [prevPos -> currPos] so
   * high-speed charged shots cannot tunnel past the goalkeeper between frames.
   */
  public tryDeflectShotSwept(
    keeperX: number,
    keeperZ: number,
    prevPos: THREE.Vector3,
    currPos: THREE.Vector3,
    ballVel: THREE.Vector3,
  ): boolean {
    const vxTowardGoal = ballVel.x * -this.outDirX;
    if (vxTowardGoal < 2.0) return false;

    const halfReachZ = this.saveTimer > 0 ? 0.94 : 0.64;
    const maxReachY = this.savePose === 'save_high' && this.saveTimer > 0 ? 1.28 : 0.94;

    const segDx = currPos.x - prevPos.x;
    let t = 1.0;
    if (Math.abs(segDx) > 0.0001) {
      t = THREE.MathUtils.clamp((keeperX - prevPos.x) / segDx, 0, 1);
    }

    const hitX = THREE.MathUtils.lerp(prevPos.x, currPos.x, t);
    const hitY = THREE.MathUtils.lerp(prevPos.y, currPos.y, t);
    const hitZ = THREE.MathUtils.lerp(prevPos.z, currPos.z, t);

    if (Math.abs(hitX - keeperX) > 0.66) return false;

    if (Math.abs(hitZ - keeperZ) <= halfReachZ && hitY >= -0.05 && hitY <= maxReachY) {
      currPos.x = keeperX + this.outDirX * 0.56;
      currPos.z = hitZ;
      currPos.y = Math.max(0.14, hitY);
      ballVel.x = this.outDirX * Math.max(2.6, Math.abs(ballVel.x) * 0.36);
      ballVel.z = ballVel.z * 0.52 + Math.sign(hitZ - keeperZ || 1) * 1.45;
      ballVel.y = Math.max(1.2, ballVel.y * 0.35 + 1.15);
      if (this.saveTimer <= 0) {
        this.saveDuration = 0.52;
        this.saveTimer = this.saveDuration;
        const sideSign = this.team === 'home' ? -1 : 1;
        if (hitY > 0.6 && Math.abs(hitZ - keeperZ) < 0.55) {
          this.savePose = 'save_high';
        } else {
          this.savePose = (hitZ - keeperZ) * sideSign > 0 ? 'save_left' : 'save_right';
        }
      }
      return true;
    }

    return false;
  }

  public clampCreasePosition(pos: { x: number; z: number }): void {
    const minFromGoal = 0.62;
    const maxFromGoal = 2.05;
    if (this.team === 'home') {
      pos.x = THREE.MathUtils.clamp(pos.x, this.goalX + minFromGoal, this.goalX + maxFromGoal);
    } else {
      pos.x = THREE.MathUtils.clamp(pos.x, this.goalX - maxFromGoal, this.goalX - minFromGoal);
    }
    pos.z = THREE.MathUtils.clamp(
      pos.z,
      -(ARENA_CONFIG.goal.innerWidth * 0.5 + 0.32),
      ARENA_CONFIG.goal.innerWidth * 0.5 + 0.32,
    );
  }
}
