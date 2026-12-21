import * as THREE from 'three';

/**
 * Exact Phase 12 mutually exclusive states for the Advanced Fast Jumping Ball Steal System:
 *
 *   NORMAL_SWIMMING
 *   → STEAL_APPROACH
 *   → STEAL_JUMP
 *   → STEAL_ARM_EXTENSION
 *   → STEAL_CONTACT
 *   → BALL_DISLODGED
 *   → LOOSE_BALL
 *   → BALL_RECOVERY
 *   → BALL_PICKUP
 *   → POSSESSION_ESTABLISHED
 *   → RETURN_TO_SWIMMING
 *   → NORMAL_SWIMMING
 *
 *   (Alternate exits: STEAL_FAILED -> RETURN_TO_SWIMMING, FOUL_INTERRUPTED -> RETURN_TO_SWIMMING)
 */
export type StealState =
  | 'NORMAL_SWIMMING'
  | 'STEAL_APPROACH'
  | 'STEAL_JUMP'
  | 'STEAL_ARM_EXTENSION'
  | 'STEAL_CONTACT'
  | 'BALL_DISLODGED'
  | 'LOOSE_BALL'
  | 'BALL_RECOVERY'
  | 'BALL_PICKUP'
  | 'POSSESSION_ESTABLISHED'
  | 'STEAL_FAILED'
  | 'FOUL_INTERRUPTED'
  | 'RETURN_TO_SWIMMING';

export type StealFoulReason =
  | 'Illegal Push'
  | 'Illegal Holding'
  | 'Interference From Behind';

export const STEAL_CONFIG = {
  // Activation & recovery timing (fast, athletic single-press F action)
  /** Maximum horizontal distance from opponent carrier to initiate a jumping steal (meters). */
  activationMaxRange: 2.75,
  /** Maximum forward/side lunge boost speed added physically during approach/jump (m/s). */
  approachBurstSpeed: 3.15,
  /** Duration of STEAL_APPROACH burst & torso turn toward ball (seconds). */
  approachDuration: 0.10,
  /** Duration of explosive upward STEAL_JUMP rise from water (seconds). */
  jumpDuration: 0.16,
  /** Peak vertical body rise above normal waterline during STEAL_JUMP (meters). */
  jumpPeakLiftMeters: 0.36,
  /** Duration of rapid dynamic IK STEAL_ARM_EXTENSION toward ball (seconds). */
  armExtensionDuration: 0.15,
  /** Synchronized STEAL_CONTACT evaluation window (seconds). */
  contactDuration: 0.08,
  /** Brief pause as the dislodged ball arcs out into the water before swimming recovery. */
  looseBallGraceDuration: 0.24,
  /** Maximum time allowed for BALL_RECOVERY swimming toward loose ball. */
  recoveryMaxDuration: 4.0,
  /** Horizontal distance to loose ball where BALL_PICKUP begins. */
  recoveryPickupStartDist: 1.48,
  /** Realistic, deliberate pickup animation duration after dislodging (seconds). */
  recoveryPickupDuration: 0.92,
  /** Brief confirmation beat once possession is established. */
  possessionHoldDuration: 0.35,
  /** Smooth water re-entry & failure recovery duration. */
  failedDuration: 0.32,
  /** Smooth return-to-swimming blend duration. */
  returnToSwimDuration: 0.28,
  /** Foul interruption display/recovery duration. */
  foulInterruptDuration: 0.65,
  /** Cooldown after recovery before F can trigger another steal attempt. */
  reActivateCooldown: 0.45,
  /** Cooldown after a foul interruption. */
  foulCooldown: 1.05,

  // Physical hand-to-ball & defensive contact geometry (PlayerCollision MIN_PLAYER_SEPARATION = 1.12m)
  /** Maximum 3D hand-to-ball distance that counts as real physical ball contact (meters). */
  legalHandBallContactDist: 0.62,
  /** Strict tight 3D hand-to-ball distance treated as clean ball contact (suppresses false fouls). */
  cleanBallContactDist: 0.56,
  /** Minimum facing alignment toward the opponent ball during extension/contact. */
  minFacingBallDot: 0.22,

  // Illegal physical contact thresholds (strictly inside PlayerCollision 1.12m separation)
  illegalBodyContactDist: 1.06,
  illegalHoldPinDist: 1.14,
  illegalPushSpeedThreshold: 1.50,
  illegalHoldDurationThreshold: 0.72,
  behindAttackDotThreshold: 0.62,
  behindPushSpeedThreshold: 1.15,

  // Physical knock-loose impulse (realistic water polo swat into reachable open water)
  knockHorizSpeed: 2.65,
  knockUpSpeed: 1.85,
  opponentRecoilSeconds: 0.58,
  opponentPickupLockoutSeconds: 0.76,
} as const;

export interface StealContactInput {
  isStealActionActive: boolean;
  hasOpponentCarrier: boolean;
  bodyDist: number;
  handToBallDist: number;
  closingPushSpeed: number;
  stealerFacingBallDot: number;
  behindCarrierDot: number;
  bodyHoldSeconds: number;
}

export interface StealContactEvaluation {
  canLegalBallContact: boolean;
  illegalFoul: StealFoulReason | null;
}

/**
 * Pure physical defensive-contact evaluator.
 * - Pressing F alone or out of range NEVER triggers a foul.
 * - Clean hand-to-ball contact NEVER triggers a foul.
 * - Ordinary swimming contact NEVER triggers a foul.
 * - Only real illegal pushing, sustained holding, or rear body charging triggers a foul.
 */
export function evaluateDefensiveContact(input: StealContactInput): StealContactEvaluation {
  if (!input.isStealActionActive || !input.hasOpponentCarrier) {
    return { canLegalBallContact: false, illegalFoul: null };
  }

  // Clean hand-to-ball reach always resolves as legal ball play first
  if (
    input.handToBallDist <= STEAL_CONFIG.cleanBallContactDist &&
    input.stealerFacingBallDot >= STEAL_CONFIG.minFacingBallDot
  ) {
    return { canLegalBallContact: true, illegalFoul: null };
  }

  // Evaluate illegal body interference strictly inside close torso contact
  if (input.bodyDist <= STEAL_CONFIG.illegalBodyContactDist) {
    if (
      input.behindCarrierDot >= STEAL_CONFIG.behindAttackDotThreshold &&
      input.closingPushSpeed >= STEAL_CONFIG.behindPushSpeedThreshold
    ) {
      return { canLegalBallContact: false, illegalFoul: 'Interference From Behind' };
    }

    if (input.closingPushSpeed >= STEAL_CONFIG.illegalPushSpeedThreshold) {
      return { canLegalBallContact: false, illegalFoul: 'Illegal Push' };
    }

    if (
      input.bodyDist <= STEAL_CONFIG.illegalHoldPinDist &&
      input.bodyHoldSeconds >= STEAL_CONFIG.illegalHoldDurationThreshold
    ) {
      return { canLegalBallContact: false, illegalFoul: 'Illegal Holding' };
    }
  }

  const canLegalBallContact =
    input.handToBallDist <= STEAL_CONFIG.legalHandBallContactDist &&
    input.stealerFacingBallDot >= STEAL_CONFIG.minFacingBallDot;

  return { canLegalBallContact, illegalFoul: null };
}

export interface StealTriggerCheckInput {
  isLivePlay: boolean;
  /** Back-compatible alias for stealerHasBall. */
  humanHasBall?: boolean;
  stealerHasBall?: boolean;
  carrierTeam: 'none' | 'home' | 'away';
  carrierId: string | null;
  stealerX: number;
  stealerZ: number;
  carrierX: number | null;
  carrierZ: number | null;
}

export interface StealUpdateInput {
  dt: number;
  isLivePlay: boolean;
  /** Back-compatible aliases for human stealer callers. */
  humanHasBall?: boolean;
  stealerHasBall?: boolean;
  carrierTeam: 'none' | 'home' | 'away';
  carrierId: string | null;
  ballX: number;
  ballY: number;
  ballZ: number;
  stealerX: number;
  stealerZ: number;
  stealerYaw: number;
  stealerVx: number;
  stealerVz: number;
  stealerHandWorld: THREE.Vector3;
  ballWorld: THREE.Vector3;
  carrierX: number | null;
  carrierZ: number | null;
  carrierYaw: number | null;
  isHumanPickupActive?: boolean;
  humanPickupCompleted?: boolean;
  humanJustAttached?: boolean;
  isStealerPickupActive?: boolean;
  stealerPickupCompleted?: boolean;
  stealerJustAttached?: boolean;
  /** Optional physical hand dispersion for lower AI skill levels (meters, 0 = exact). */
  handAimJitterMeters?: number;
  /** Optional recovery quickness multiplier (scales loose-ball grace duration slightly). */
  recoveryQuickness?: number;
}

export interface StealUpdateResult {
  state: StealState;
  stateProgress: number;
  /** Vertical lunge lift above waterline (meters, 0 during normal swim). */
  jumpLiftMeters: number;
  /** Normalized 0..1 dynamic IK arm extension blend weight. */
  armExtensionWeight: number;
  /** True when the player should steer aggressively toward targetCarrier / ball. */
  wantsApproachSteer: boolean;
  /** True during BALL_RECOVERY when steering toward loose ball. */
  wantsRecoverySwim: boolean;
  /** Fires once on transition into BALL_PICKUP. */
  wantsStartRecoveryPickup: boolean;
  /** Fires once on jump takeoff for water splash & audio. */
  justJumped: boolean;
  /** Fires once on re-entry into water for splash disturbance. */
  justLandedInWater: boolean;
  /** Fires once when hand makes legal contact with ball. */
  justContactedBall: boolean;
  /** Fires once when opponent's ball must detach & enter BallPhysics. */
  justDislodged: boolean;
  dislodgedCarrierId: string | null;
  knockVelocity: THREE.Vector3;
  /** Fires once if actual illegal contact triggers referee foul. */
  foulTriggered: StealFoulReason | null;
  /** Opponent carrier currently targeted by active steal attempt (for AI defense reaction). */
  targetCarrierId: string | null;
  /** Live world-space target that the dynamic arm IK tracks. */
  ikTargetWorld: THREE.Vector3;
  /** Compact HUD feedback label (null when NORMAL_SWIMMING). */
  feedbackLabel: string | null;
}

/**
 * Coordinates the fast jumping water polo steal mechanic using a 13-state
 * mutually exclusive state machine, real hand-to-ball distance checks,
 * dynamic 3D ball tracking, and foul discrimination. Shared identically
 * between human players and AI defenders on either team.
 */
export class StealSystem {
  private readonly stealerTeam: 'home' | 'away';
  private readonly opponentTeam: 'home' | 'away';
  private readonly aimSeed: number;

  private state: StealState = 'NORMAL_SWIMMING';
  private stateElapsed = 0;
  private lifeElapsed = 0;
  private cooldown = 0;
  private bodyHoldSeconds = 0;
  private targetCarrierId: string | null = null;
  private lastFoulReason: StealFoulReason | null = null;
  private wasElevated = false;
  private dynamicPeakLift: number = STEAL_CONFIG.jumpPeakLiftMeters;

  private readonly knockVel = new THREE.Vector3();
  private readonly ikTarget = new THREE.Vector3();

  constructor(stealerTeam: 'home' | 'away' = 'home', aimSeed = 0) {
    this.stealerTeam = stealerTeam;
    this.opponentTeam = stealerTeam === 'home' ? 'away' : 'home';
    this.aimSeed = aimSeed;
  }

  public getStealerTeam(): 'home' | 'away' {
    return this.stealerTeam;
  }

  public getState(): StealState {
    return this.state;
  }

  public getStateElapsed(): number {
    return this.stateElapsed;
  }

  public getTargetCarrierId(): string | null {
    return this.targetCarrierId;
  }

  public getCooldown(): number {
    return this.cooldown;
  }

  public isBusy(): boolean {
    return this.state !== 'NORMAL_SWIMMING';
  }

  public isAttemptInFlight(): boolean {
    return (
      this.state === 'STEAL_APPROACH' ||
      this.state === 'STEAL_JUMP' ||
      this.state === 'STEAL_ARM_EXTENSION' ||
      this.state === 'STEAL_CONTACT'
    );
  }

  public canActivate(input: StealTriggerCheckInput): boolean {
    if (!input.isLivePlay) return false;
    const stealerHasBall = Boolean(input.stealerHasBall ?? input.humanHasBall);
    if (stealerHasBall) return false;
    if (this.state !== 'NORMAL_SWIMMING' || this.cooldown > 0) return false;
    if (input.carrierTeam !== this.opponentTeam || !input.carrierId) return false;
    if (input.carrierX === null || input.carrierZ === null) return false;
    const dist = Math.hypot(input.carrierX - input.stealerX, input.carrierZ - input.stealerZ);
    return dist <= STEAL_CONFIG.activationMaxRange;
  }

  /**
   * Starts STEAL_APPROACH immediately if an opposing carrier is within valid
   * physical range and no steal sequence is active.
   */
  public triggerAttempt(input: StealTriggerCheckInput): boolean {
    if (!this.canActivate(input)) return false;
    this.targetCarrierId = input.carrierId;
    this.bodyHoldSeconds = 0;
    this.lastFoulReason = null;
    this.dynamicPeakLift = STEAL_CONFIG.jumpPeakLiftMeters;
    this.transitionTo('STEAL_APPROACH');
    return true;
  }

  public reset(): void {
    this.state = 'NORMAL_SWIMMING';
    this.stateElapsed = 0;
    this.cooldown = 0;
    this.bodyHoldSeconds = 0;
    this.targetCarrierId = null;
    this.lastFoulReason = null;
    this.wasElevated = false;
    this.dynamicPeakLift = STEAL_CONFIG.jumpPeakLiftMeters;
  }

  private transitionTo(next: StealState): void {
    this.state = next;
    this.stateElapsed = 0;
  }

  private computeKnockVelocity(
    stealerX: number,
    stealerZ: number,
    carrierX: number,
    carrierZ: number,
    stealerYaw: number,
    ballVelX: number,
    ballVelZ: number,
  ): void {
    // Dislodge perpendicular/forward away from carrier's chest into open water toward stealer
    const toStealerX = stealerX - carrierX;
    const toStealerZ = stealerZ - carrierZ;
    const len = Math.hypot(toStealerX, toStealerZ);
    const nx = len > 0.001 ? toStealerX / len : -Math.sin(stealerYaw);
    const nz = len > 0.001 ? toStealerZ / len : -Math.cos(stealerYaw);

    const perpX = -nz;
    const perpZ = nx;
    const dirX = nx * 0.65 + perpX * 0.72 + ballVelX * 0.08;
    const dirZ = nz * 0.65 + perpZ * 0.72 + ballVelZ * 0.08;
    const dirLen = Math.max(0.001, Math.hypot(dirX, dirZ));

    this.knockVel.set(
      (dirX / dirLen) * STEAL_CONFIG.knockHorizSpeed,
      STEAL_CONFIG.knockUpSpeed,
      (dirZ / dirLen) * STEAL_CONFIG.knockHorizSpeed,
    );
  }

  public update(input: StealUpdateInput): StealUpdateResult {
    const dt = Math.min(Math.max(0, input.dt), 0.05);
    this.cooldown = Math.max(0, this.cooldown - dt);
    this.stateElapsed += dt;
    this.lifeElapsed += dt;

    const stealerHasBall = Boolean(input.stealerHasBall ?? input.humanHasBall);
    const stealerPickupCompleted = Boolean(input.stealerPickupCompleted ?? input.humanPickupCompleted);
    const stealerJustAttached = Boolean(input.stealerJustAttached ?? input.humanJustAttached);
    const isStealerPickupActive = Boolean(input.isStealerPickupActive ?? input.isHumanPickupActive);

    let justJumped = false;
    let justLandedInWater = false;
    let justContactedBall = false;
    let justDislodged = false;
    let dislodgedCarrierId: string | null = null;
    let foulTriggered: StealFoulReason | null = null;
    let wantsApproachSteer = false;
    let wantsRecoverySwim = false;
    let wantsStartRecoveryPickup = false;

    if (!input.isLivePlay) {
      if (this.state !== 'NORMAL_SWIMMING') {
        this.reset();
      }
      return this.buildResult(
        0,
        0,
        0,
        wantsApproachSteer,
        wantsRecoverySwim,
        wantsStartRecoveryPickup,
        justJumped,
        justLandedInWater,
        justContactedBall,
        justDislodged,
        dislodgedCarrierId,
        foulTriggered,
      );
    }

    // Track live ball target smoothly in world space (with optional physical aim dispersion)
    this.ikTarget.copy(input.ballWorld);
    const jitter = input.handAimJitterMeters ?? 0;
    if (jitter > 0.002 && this.isAttemptInFlight()) {
      const phase = this.lifeElapsed * 5.2 + this.aimSeed;
      this.ikTarget.x += Math.sin(phase) * jitter;
      this.ikTarget.y += Math.cos(phase * 1.37) * jitter * 0.65;
      this.ikTarget.z += Math.cos(phase * 0.83) * jitter;
    }

    // Dynamically adjust jump lift for higher overhead ball holds while keeping feet realistic
    if (this.isAttemptInFlight()) {
      const desiredPeak =
        STEAL_CONFIG.jumpPeakLiftMeters + THREE.MathUtils.clamp((input.ballWorld.y - 0.48) * 0.42, 0, 0.14);
      const liftLerp = 1 - Math.exp(-dt * 12);
      this.dynamicPeakLift = THREE.MathUtils.lerp(this.dynamicPeakLift, desiredPeak, liftLerp);
    }

    const hasTargetCarrier =
      input.carrierTeam === this.opponentTeam &&
      input.carrierId !== null &&
      this.targetCarrierId !== null &&
      input.carrierId === this.targetCarrierId &&
      input.carrierX !== null &&
      input.carrierZ !== null &&
      input.carrierYaw !== null;

    let bodyDist = 99;
    let handToBallDist = 99;
    let closingPushSpeed = 0;
    let stealerFacingBallDot = -1;
    let behindCarrierDot = -1;

    if (hasTargetCarrier && input.carrierX !== null && input.carrierZ !== null && input.carrierYaw !== null) {
      const dxC = input.carrierX - input.stealerX;
      const dzC = input.carrierZ - input.stealerZ;
      bodyDist = Math.hypot(dxC, dzC);
      handToBallDist = input.stealerHandWorld.distanceTo(input.ballWorld);

      if (bodyDist > 0.001) {
        const nx = dxC / bodyDist;
        const nz = dzC / bodyDist;
        closingPushSpeed = input.stealerVx * nx + input.stealerVz * nz;

        const toStealerX = -nx;
        const toStealerZ = -nz;
        const carrierBackX = -Math.sin(input.carrierYaw);
        const carrierBackZ = -Math.cos(input.carrierYaw);
        behindCarrierDot = toStealerX * carrierBackX + toStealerZ * carrierBackZ;
      }

      const toBallX = input.ballWorld.x - input.stealerX;
      const toBallZ = input.ballWorld.z - input.stealerZ;
      const ballHoriz = Math.hypot(toBallX, toBallZ);
      if (ballHoriz > 0.001) {
        const fwdX = Math.sin(input.stealerYaw);
        const fwdZ = Math.cos(input.stealerYaw);
        stealerFacingBallDot = (toBallX / ballHoriz) * fwdX + (toBallZ / ballHoriz) * fwdZ;
      }
    }

    // Evaluate illegal body contact ONLY during active physical engagement
    const inPhysicalAttempt = this.isAttemptInFlight();
    if (inPhysicalAttempt && hasTargetCarrier) {
      const isPinning =
        bodyDist <= STEAL_CONFIG.illegalHoldPinDist &&
        handToBallDist > STEAL_CONFIG.cleanBallContactDist;
      this.bodyHoldSeconds = isPinning ? this.bodyHoldSeconds + dt : Math.max(0, this.bodyHoldSeconds - dt * 2.5);

      const contactEval = evaluateDefensiveContact({
        isStealActionActive: true,
        hasOpponentCarrier: true,
        bodyDist,
        handToBallDist,
        closingPushSpeed,
        stealerFacingBallDot,
        behindCarrierDot,
        bodyHoldSeconds: this.bodyHoldSeconds,
      });

      if (contactEval.illegalFoul) {
        this.lastFoulReason = contactEval.illegalFoul;
        foulTriggered = contactEval.illegalFoul;
        this.cooldown = STEAL_CONFIG.foulCooldown;
        this.bodyHoldSeconds = 0;
        this.transitionTo('FOUL_INTERRUPTED');
      }
    }

    switch (this.state) {
      case 'NORMAL_SWIMMING': {
        this.bodyHoldSeconds = 0;
        this.targetCarrierId = null;
        break;
      }

      case 'STEAL_APPROACH': {
        wantsApproachSteer = true;
        if (!hasTargetCarrier || bodyDist > STEAL_CONFIG.activationMaxRange + 0.65) {
          this.transitionTo('STEAL_FAILED');
          break;
        }
        if (this.stateElapsed >= STEAL_CONFIG.approachDuration) {
          justJumped = true;
          this.transitionTo('STEAL_JUMP');
        }
        break;
      }

      case 'STEAL_JUMP': {
        wantsApproachSteer = true;
        if (!hasTargetCarrier) {
          this.transitionTo('STEAL_FAILED');
          break;
        }
        if (this.stateElapsed >= STEAL_CONFIG.jumpDuration) {
          this.transitionTo('STEAL_ARM_EXTENSION');
        }
        break;
      }

      case 'STEAL_ARM_EXTENSION': {
        wantsApproachSteer = true;
        if (!hasTargetCarrier) {
          this.transitionTo('STEAL_FAILED');
          break;
        }
        if (this.stateElapsed >= STEAL_CONFIG.armExtensionDuration) {
          justContactedBall = true;
          this.transitionTo('STEAL_CONTACT');
        }
        break;
      }

      case 'STEAL_CONTACT': {
        wantsApproachSteer = true;
        if (!hasTargetCarrier) {
          this.transitionTo('STEAL_FAILED');
          break;
        }

        const evalRes = evaluateDefensiveContact({
          isStealActionActive: true,
          hasOpponentCarrier: true,
          bodyDist,
          handToBallDist,
          closingPushSpeed,
          stealerFacingBallDot,
          behindCarrierDot,
          bodyHoldSeconds: this.bodyHoldSeconds,
        });

        if (evalRes.illegalFoul) {
          this.lastFoulReason = evalRes.illegalFoul;
          foulTriggered = evalRes.illegalFoul;
          this.cooldown = STEAL_CONFIG.foulCooldown;
          this.transitionTo('FOUL_INTERRUPTED');
          break;
        }

        if (evalRes.canLegalBallContact) {
          // Physical hand-to-ball contact succeeded! Detach & launch free ball immediately.
          this.computeKnockVelocity(
            input.stealerX,
            input.stealerZ,
            input.carrierX!,
            input.carrierZ!,
            input.stealerYaw,
            input.stealerVx,
            input.stealerVz,
          );
          justDislodged = true;
          dislodgedCarrierId = this.targetCarrierId;
          this.transitionTo('BALL_DISLODGED');
          break;
        }

        if (this.stateElapsed >= STEAL_CONFIG.contactDuration) {
          // Hand did not reach the ball in time (opponent protected or moved away)
          this.transitionTo('STEAL_FAILED');
        }
        break;
      }

      case 'BALL_DISLODGED': {
        // Explicit discrete transition to LOOSE_BALL
        this.transitionTo('LOOSE_BALL');
        break;
      }

      case 'LOOSE_BALL': {
        if (input.carrierTeam !== 'none') {
          // Someone else already collected the loose ball
          this.transitionTo('RETURN_TO_SWIMMING');
          break;
        }
        const quickness = Math.max(0.65, input.recoveryQuickness ?? 1.0);
        if (this.stateElapsed >= STEAL_CONFIG.looseBallGraceDuration / quickness) {
          this.transitionTo('BALL_RECOVERY');
          wantsRecoverySwim = true;
        }
        break;
      }

      case 'BALL_RECOVERY': {
        if (input.carrierTeam !== 'none') {
          this.transitionTo('RETURN_TO_SWIMMING');
          break;
        }
        if (this.stateElapsed >= STEAL_CONFIG.recoveryMaxDuration) {
          this.transitionTo('RETURN_TO_SWIMMING');
          break;
        }
        const distToBall = Math.hypot(input.ballX - input.stealerX, input.ballZ - input.stealerZ);
        if (distToBall <= STEAL_CONFIG.recoveryPickupStartDist && input.ballY <= 1.05) {
          wantsStartRecoveryPickup = true;
          this.transitionTo('BALL_PICKUP');
        } else {
          wantsRecoverySwim = true;
        }
        break;
      }

      case 'BALL_PICKUP': {
        if (stealerHasBall && stealerPickupCompleted) {
          this.transitionTo('POSSESSION_ESTABLISHED');
          break;
        }
        if (stealerJustAttached) {
          break;
        }
        if (input.carrierTeam === this.opponentTeam || (!isStealerPickupActive && !stealerHasBall)) {
          this.transitionTo('RETURN_TO_SWIMMING');
        }
        break;
      }

      case 'POSSESSION_ESTABLISHED': {
        if (!stealerHasBall || this.stateElapsed >= STEAL_CONFIG.possessionHoldDuration) {
          this.transitionTo('RETURN_TO_SWIMMING');
        }
        break;
      }

      case 'STEAL_FAILED': {
        if (this.stateElapsed >= STEAL_CONFIG.failedDuration) {
          this.transitionTo('RETURN_TO_SWIMMING');
        }
        break;
      }

      case 'FOUL_INTERRUPTED': {
        if (this.stateElapsed >= STEAL_CONFIG.foulInterruptDuration) {
          this.lastFoulReason = null;
          this.transitionTo('RETURN_TO_SWIMMING');
        }
        break;
      }

      case 'RETURN_TO_SWIMMING': {
        if (this.stateElapsed >= STEAL_CONFIG.returnToSwimDuration) {
          this.targetCarrierId = null;
          this.lastFoulReason = null;
          this.cooldown = Math.max(this.cooldown, STEAL_CONFIG.reActivateCooldown);
          this.transitionTo('NORMAL_SWIMMING');
        }
        break;
      }
    }

    // Compute smooth jump elevation & dynamic arm IK extension weights
    const { progress, jumpLift, armExt } = this.computeMotionWeights();
    const isElevatedNow = jumpLift > 0.08;
    if (this.wasElevated && !isElevatedNow) {
      justLandedInWater = true;
    }
    this.wasElevated = isElevatedNow;

    return this.buildResult(
      progress,
      jumpLift,
      armExt,
      wantsApproachSteer,
      wantsRecoverySwim,
      wantsStartRecoveryPickup,
      justJumped,
      justLandedInWater,
      justContactedBall,
      justDislodged,
      dislodgedCarrierId,
      foulTriggered,
    );
  }

  private computeMotionWeights(): { progress: number; jumpLift: number; armExt: number } {
    const peak = this.dynamicPeakLift;
    switch (this.state) {
      case 'STEAL_APPROACH': {
        const p = Math.min(1, this.stateElapsed / STEAL_CONFIG.approachDuration);
        // Subtle water-coil dip before springing up
        return { progress: p, jumpLift: -0.05 * Math.sin(p * Math.PI * 0.5), armExt: p * 0.2 };
      }
      case 'STEAL_JUMP': {
        const p = Math.min(1, this.stateElapsed / STEAL_CONFIG.jumpDuration);
        const eased = 1 - Math.pow(1 - p, 2);
        return { progress: p, jumpLift: peak * eased, armExt: 0.2 + eased * 0.45 };
      }
      case 'STEAL_ARM_EXTENSION': {
        const p = Math.min(1, this.stateElapsed / STEAL_CONFIG.armExtensionDuration);
        const eased = 1 - Math.pow(1 - p, 2.2);
        // Hold peak apex briefly then begin slight natural gravity descent
        return { progress: p, jumpLift: peak * (1 - 0.12 * p), armExt: 0.65 + eased * 0.35 };
      }
      case 'STEAL_CONTACT': {
        const p = Math.min(1, this.stateElapsed / STEAL_CONFIG.contactDuration);
        return { progress: p, jumpLift: peak * (0.88 - 0.24 * p), armExt: 1.0 };
      }
      case 'BALL_DISLODGED':
      case 'LOOSE_BALL': {
        const p = Math.min(1, this.stateElapsed / STEAL_CONFIG.looseBallGraceDuration);
        return { progress: p, jumpLift: peak * 0.64 * (1 - p), armExt: Math.max(0, 1 - p * 1.4) };
      }
      case 'STEAL_FAILED': {
        const p = Math.min(1, this.stateElapsed / STEAL_CONFIG.failedDuration);
        return { progress: p, jumpLift: peak * 0.64 * (1 - p), armExt: Math.max(0, 1 - p * 1.5) };
      }
      case 'RETURN_TO_SWIMMING': {
        const p = Math.min(1, this.stateElapsed / STEAL_CONFIG.returnToSwimDuration);
        return { progress: p, jumpLift: 0, armExt: 0 };
      }
      default:
        return { progress: 0, jumpLift: 0, armExt: 0 };
    }
  }

  private buildResult(
    stateProgress: number,
    jumpLiftMeters: number,
    armExtensionWeight: number,
    wantsApproachSteer: boolean,
    wantsRecoverySwim: boolean,
    wantsStartRecoveryPickup: boolean,
    justJumped: boolean,
    justLandedInWater: boolean,
    justContactedBall: boolean,
    justDislodged: boolean,
    dislodgedCarrierId: string | null,
    foulTriggered: StealFoulReason | null,
  ): StealUpdateResult {
    let feedbackLabel: string | null = null;
    switch (this.state) {
      case 'STEAL_APPROACH':
      case 'STEAL_JUMP':
      case 'STEAL_ARM_EXTENSION':
      case 'STEAL_CONTACT':
        feedbackLabel = 'Steal Attempt!';
        break;
      case 'BALL_DISLODGED':
      case 'LOOSE_BALL':
        feedbackLabel = 'Ball Dislodged!';
        break;
      case 'BALL_RECOVERY':
        feedbackLabel = 'Recovering Ball';
        break;
      case 'BALL_PICKUP':
        feedbackLabel = 'Securing Ball';
        break;
      case 'POSSESSION_ESTABLISHED':
        feedbackLabel = 'Steal Complete!';
        break;
      case 'STEAL_FAILED':
        feedbackLabel = 'Steal Missed';
        break;
      case 'FOUL_INTERRUPTED':
        feedbackLabel = this.lastFoulReason ? `Foul · ${this.lastFoulReason}` : 'Foul';
        break;
      default:
        feedbackLabel = null;
    }

    return {
      state: this.state,
      stateProgress,
      jumpLiftMeters,
      armExtensionWeight,
      wantsApproachSteer,
      wantsRecoverySwim,
      wantsStartRecoveryPickup,
      justJumped,
      justLandedInWater,
      justContactedBall,
      justDislodged,
      dislodgedCarrierId,
      knockVelocity: this.knockVel,
      foulTriggered,
      targetCarrierId: this.targetCarrierId,
      ikTargetWorld: this.ikTarget,
      feedbackLabel,
    };
  }
}
