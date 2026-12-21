import * as THREE from 'three';
import {
  DEFAULT_AI_SKILL,
  getAISkillProfile,
  type AISkillLevel,
  type AISkillProfile,
} from './AISkillConfig';
import { STEAL_CONFIG } from '../ball/StealSystem';
import {
  computeFormationAnchor,
  DEFAULT_FORMATION_ID,
  FORMATIONS,
  type FormationDefinition,
  type FormationId,
  type WorldTarget2D,
} from './Formations';
import {
  AdaptiveOpponentTracker,
  TeamTacticsDirector,
  type AdaptiveSnapshot,
  type StrategyModifiers,
} from './TacticalIntelligence';
import {
  getAttackDirectionX,
  getLeftZSign,
  getOpponentGoalX,
  getOwnGoalX,
  type AttackStrategy,
  type BallContext,
  type DefenseStrategy,
  type MatchSituationContext,
  type PlayerAgentView,
  type TeamId,
} from './TeamTypes';

export type TeamPhase = 'neutral' | 'attack' | 'defense';

export interface AITacticalOrder {
  targetX: number;
  targetZ: number;
  faceX: number;
  faceZ: number;
  arriveRadius: number;
  priority: number;
  mode: 'neutral' | 'attack' | 'defense' | 'chase' | 'press' | 'mark' | 'goalkeeper';
  markedOpponentId: string | null;
  nearestOpponentDist: number;
  ballDist: number;
  isBallChaser: boolean;
  isPrimaryPresser: boolean;
  isSupportReceiver: boolean;
  teamPhase: TeamPhase;
  attackStrategy: AttackStrategy;
  defenseStrategy: DefenseStrategy;
}

const AI_DECISION_INTERVAL = 0.12; // ~8.3 Hz tactical refresh (smooth & lightweight for 14 athletes)
const MIN_TARGET_TEAMMATE_SPACING = 2.85;
const MIN_CARRIER_SUPPORT_SPACING = 3.2;
const CHASER_LOCK_DURATION = 0.6;
const PRESSER_LOCK_DURATION = 0.55;
const CHASER_HYSTERESIS_BONUS = 1.55;
const PRESSER_HYSTERESIS_BONUS = 1.25;
const MIN_PASS_SCORE = 1.05;
const MAX_PASS_LANE_PENALTY = 1.85;
const MIN_RECEIVER_TEAMMATE_SPACING = 2.35;
const POOL_CLAMP_X = 10.8;
const POOL_CLAMP_Z = 8.45;

const DEFAULT_MATCH_SITUATION: MatchSituationContext = {
  period: 1,
  clockSeconds: 480,
  scoreHome: 0,
  scoreAway: 0,
  isLivePlay: true,
  isStoppage: false,
  isRestart: false,
  foulCallActive: false,
  foulTeam: null,
  elapsedSeconds: 0,
};

/**
 * Configurable Phase 10/13 possession settlement and patient decision timing values.
 * Note: These govern calm evaluation cadence — they NEVER force an automatic bad pass or shot.
 */
export const POSSESSION_TIMING_CONFIG = {
  minSettleSeconds: 1.5,
  normalEvalMinSeconds: 2.0,
  normalEvalMaxSeconds: 4.0,
  reEvalIntervalSeconds: 0.65,
  maxEvalWindowSeconds: 6.0,
  minTeamPassIntervalSeconds: 1.8,
  pingPongBlockSeconds: 5.5,
  goalkeeperSettleSeconds: 1.55,
  prepareShotSeconds: 0.24,
  preparePassSeconds: 0.18,
} as const;

export interface ShotEvaluation {
  shouldShoot: boolean;
  score: number;
  targetX: number;
  targetY: number;
  targetZ: number;
  recommendedPower: number;
  reason: string;
}

export interface PassEvaluation {
  target: PlayerAgentView | null;
  score: number;
  lanePenalty: number;
  reason: string;
}

export interface StealEvaluation {
  shouldSteal: boolean;
  score: number;
  reason: string;
  targetCarrierId: string | null;
}

/**
 * Shortest distance from point (px, pz) to line segment (ax, az) -> (bx, bz).
 * Zero allocations.
 */
function pointToSegmentDistance(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): number {
  const abx = bx - ax;
  const abz = bz - az;
  const lenSq = abx * abx + abz * abz;
  if (lenSq < 0.0001) {
    return Math.hypot(px - ax, pz - az);
  }
  const t = THREE.MathUtils.clamp(((px - ax) * abx + (pz - az) * abz) / lenSq, 0, 1);
  const cx = ax + abx * t;
  const cz = az + abz * t;
  return Math.hypot(px - cx, pz - cz);
}

function getAssumedSpeed(agent: PlayerAgentView): number {
  if (agent.position === 'driver_left' || agent.position === 'driver_right') return 2.48;
  if (agent.position === 'center_forward' || agent.position === 'center_defender') return 2.22;
  return 2.38;
}

/**
 * Coordinates an entire 7-player water polo team around a configurable formation (default 3-3):
 *  - Tactical AI 2.0 Director selecting 5 Attack & 5 Defense strategies with hysteresis
 *  - Adaptive Opponent Tracker learning observable tendencies (side bias, repeated pass lanes, shots)
 *  - Reachability-weighted single loose-ball interceptor with lock & hysteresis
 *  - Single primary ball-carrier presser + disciplined lane-shading defensive marking
 *  - Role-aware shooting & velocity-led passing evaluation
 */
export class TeamCoordinator {
  public readonly team: TeamId;
  private formation: FormationDefinition;
  private phase: TeamPhase = 'neutral';
  private attackBlend = 0;
  private defenseBlend = 0;
  private decisionCooldown = 0;
  private adaptiveAccumDt = 0;
  private elapsedClock = 0;

  private readonly adaptiveTracker: AdaptiveOpponentTracker;
  private readonly tacticsDirector: TeamTacticsDirector;
  private activeModifiers: Readonly<StrategyModifiers>;

  private skillLevel: AISkillLevel = DEFAULT_AI_SKILL;
  private skillProfile: AISkillProfile = getAISkillProfile(DEFAULT_AI_SKILL);

  private designatedChaserId: string | null = null;
  private designatedPresserId: string | null = null;
  private supportReceiverId: string | null = null;
  private chaserLockTimer = 0;
  private presserLockTimer = 0;
  private teamStealLockTimer = 0;
  private activeStealerId: string | null = null;

  // Phase 10 pass-loop prevention history
  private lastPasserId: string | null = null;
  private lastPassReceiverId: string | null = null;
  private lastTeamPassTime = -99;

  // Pre-allocated order storage & scratch buffers (zero GC per frame)
  private readonly orders = new Map<string, AITacticalOrder>();
  private readonly teammates: PlayerAgentView[] = [];
  private readonly opponents: PlayerAgentView[] = [];
  private readonly unmatchedOpponents: PlayerAgentView[] = [];
  private readonly markAssignments = new Map<string, PlayerAgentView>();

  private readonly _neutralAnchor: WorldTarget2D = { x: 0, z: 0 };
  private readonly _attackAnchor: WorldTarget2D = { x: 0, z: 0 };
  private readonly _defenseAnchor: WorldTarget2D = { x: 0, z: 0 };

  constructor(team: TeamId, formationId: FormationId = DEFAULT_FORMATION_ID) {
    this.team = team;
    this.formation = FORMATIONS[formationId];
    this.adaptiveTracker = new AdaptiveOpponentTracker(team);
    this.tacticsDirector = new TeamTacticsDirector(team);
    this.activeModifiers = {
      attackStrategy: 'balanced_attack',
      defenseStrategy: 'balanced_defense',
      wingSpreadScale: 1.0,
      driverInwardOffset: 0.0,
      attackDepthShift: 0.0,
      shotThresholdDelta: 0.0,
      passThresholdDelta: 0.0,
      presserDistance: 1.4,
      presserScoreBonus: 0.0,
      defenderManWeight: 0.58,
      defenderCompactness: 0.16,
      laneShadeWeight: 0.38,
    };
    // Stagger Home & Away decision updates slightly so CPU work spreads across frames
    this.decisionCooldown = team === 'away' ? AI_DECISION_INTERVAL * 0.5 : 0;
  }

  public setSkillLevel(level: AISkillLevel): void {
    this.skillLevel = level;
    this.skillProfile = getAISkillProfile(level);
  }

  public getSkillLevel(): AISkillLevel {
    return this.skillLevel;
  }

  public getSkillProfile(): AISkillProfile {
    return this.skillProfile;
  }

  public getActiveStealerId(): string | null {
    return this.activeStealerId;
  }

  public isTeamStealLocked(): boolean {
    return this.teamStealLockTimer > 0;
  }

  public notifyTeamStealStarted(agentId: string, cooldownOverride?: number): void {
    this.activeStealerId = agentId;
    this.teamStealLockTimer = Math.max(
      this.teamStealLockTimer,
      cooldownOverride ?? this.skillProfile.teamStealCooldown,
    );
  }

  public notifyTeamStealEnded(agentId: string): void {
    if (this.activeStealerId === agentId) {
      this.activeStealerId = null;
    }
  }

  public setFormation(formationId: FormationId): void {
    this.formation = FORMATIONS[formationId];
    this.decisionCooldown = 0;
  }

  public getFormation(): FormationDefinition {
    return this.formation;
  }

  public getPhase(): TeamPhase {
    return this.phase;
  }

  public getAttackStrategy(): AttackStrategy {
    return this.tacticsDirector.getAttackStrategy();
  }

  public getDefenseStrategy(): DefenseStrategy {
    return this.tacticsDirector.getDefenseStrategy();
  }

  public getAdaptiveSnapshot(): Readonly<AdaptiveSnapshot> {
    return this.adaptiveTracker.getSnapshot();
  }

  public forceStrategies(atk: AttackStrategy, def: DefenseStrategy): void {
    this.tacticsDirector.forceStrategies(atk, def);
    this.decisionCooldown = 0;
  }

  public observeOpponentPass(passerId: string, receiverId: string | null): void {
    this.adaptiveTracker.observePass(passerId, receiverId);
  }

  public observeOpponentShot(originX: number, originZ: number, targetY: number, targetZ: number): void {
    this.adaptiveTracker.observeShot(originX, originZ, targetY, targetZ);
  }

  public getOrder(agentId: string): AITacticalOrder | undefined {
    return this.orders.get(agentId);
  }

  public getDesignatedChaserId(): string | null {
    return this.designatedChaserId;
  }

  public getDesignatedPresserId(): string | null {
    return this.designatedPresserId;
  }

  /**
   * Forces immediate tactical refresh when possession changes or a pass/shot occurs.
   */
  public invalidateDecisions(clearLocks = false): void {
    this.decisionCooldown = 0;
    if (clearLocks) {
      this.chaserLockTimer = 0;
      this.presserLockTimer = 0;
      this.designatedChaserId = null;
      this.designatedPresserId = null;
      this.activeStealerId = null;
    }
  }

  /**
   * Records a completed pass release for team-wide cooldown and ping-pong prevention.
   */
  public recordPass(passerId: string, receiverId: string | null, elapsedSeconds: number): void {
    this.lastPasserId = passerId;
    this.lastPassReceiverId = receiverId;
    this.lastTeamPassTime = elapsedSeconds;
  }

  public resetPassHistory(): void {
    this.lastPasserId = null;
    this.lastPassReceiverId = null;
    this.lastTeamPassTime = -99;
  }

  public resetIntelligence(): void {
    this.resetPassHistory();
    this.teamStealLockTimer = 0;
    this.activeStealerId = null;
    this.adaptiveTracker.reset();
    this.tacticsDirector.reset();
    this.invalidateDecisions(true);
  }

  public canTeamPass(elapsedSeconds: number): boolean {
    return elapsedSeconds - this.lastTeamPassTime >= POSSESSION_TIMING_CONFIG.minTeamPassIntervalSeconds;
  }

  /**
   * Computes fraction (0..1) of non-carrier, non-GK teammates settled near their tactical anchor.
   */
  public getTeammateReadinessFraction(carrierId: string | null): number {
    let total = 0;
    let ready = 0;
    for (let i = 0; i < this.teammates.length; i++) {
      const m = this.teammates[i];
      if (m.isGoalkeeper || m.id === carrierId) continue;
      const ord = this.orders.get(m.id);
      if (!ord) continue;
      total += 1;
      if (Math.hypot(ord.targetX - m.x, ord.targetZ - m.z) <= 1.85) {
        ready += 1;
      }
    }
    return total > 0 ? ready / total : 1;
  }

  public update(
    dt: number,
    elapsedSeconds: number,
    ball: BallContext,
    allAgents: readonly PlayerAgentView[],
    isActivePlay: boolean,
    matchSituation: MatchSituationContext = DEFAULT_MATCH_SITUATION,
  ): void {
    this.elapsedClock = elapsedSeconds;
    const effectivePlay = isActivePlay && !matchSituation.isStoppage;

    // Smoothly blend team tactical phase weights every frame so targets glide seamlessly
    const desiredPhase: TeamPhase = !effectivePlay
      ? 'neutral'
      : ball.possession === this.team
        ? 'attack'
        : ball.possession === 'none'
          ? 'neutral'
          : 'defense';
    this.phase = desiredPhase;

    const targetAtk = desiredPhase === 'attack' ? 1 : 0;
    const targetDef = desiredPhase === 'defense' ? 1 : 0;
    this.attackBlend = THREE.MathUtils.damp(this.attackBlend, targetAtk, 1.9, dt);
    this.defenseBlend = THREE.MathUtils.damp(this.defenseBlend, targetDef, 2.2, dt);

    this.chaserLockTimer = Math.max(0, this.chaserLockTimer - dt);
    this.presserLockTimer = Math.max(0, this.presserLockTimer - dt);
    this.teamStealLockTimer = Math.max(0, this.teamStealLockTimer - dt);
    this.adaptiveAccumDt += dt;

    this.decisionCooldown -= dt;
    if (this.decisionCooldown > 0 && this.orders.size > 0) {
      return;
    }
    const tickDt = Math.max(AI_DECISION_INTERVAL * 0.5, this.adaptiveAccumDt);
    this.adaptiveAccumDt = 0;
    this.decisionCooldown = AI_DECISION_INTERVAL;

    this.rebuildLists(allAgents);

    let oppCarrier: PlayerAgentView | null = null;
    if (ball.carrierId && ball.possession !== this.team) {
      for (let i = 0; i < this.opponents.length; i++) {
        if (this.opponents[i].id === ball.carrierId) {
          oppCarrier = this.opponents[i];
          break;
        }
      }
    }
    if (effectivePlay) {
      this.adaptiveTracker.observeCarrierFrame(tickDt, ball, oppCarrier);
    }

    this.activeModifiers = this.tacticsDirector.update(
      tickDt,
      ball,
      matchSituation,
      this.adaptiveTracker.getSnapshot(),
      this.opponents,
    );

    this.selectChaserAndPresser(ball, effectivePlay);
    this.selectSupportReceiver(ball, effectivePlay);
    this.assignDefensiveMarks(ball);
    this.computeAllOrders(ball, effectivePlay);
  }

  private ensureOrder(agentId: string): AITacticalOrder {
    let order = this.orders.get(agentId);
    if (!order) {
      order = {
        targetX: 0,
        targetZ: 0,
        faceX: 0,
        faceZ: 0,
        arriveRadius: 0.65,
        priority: 1,
        mode: 'neutral',
        markedOpponentId: null,
        nearestOpponentDist: 99,
        ballDist: 99,
        isBallChaser: false,
        isPrimaryPresser: false,
        isSupportReceiver: false,
        teamPhase: 'neutral',
        attackStrategy: 'balanced_attack',
        defenseStrategy: 'balanced_defense',
      };
      this.orders.set(agentId, order);
    }
    return order;
  }

  private rebuildLists(allAgents: readonly PlayerAgentView[]): void {
    this.teammates.length = 0;
    this.opponents.length = 0;
    for (let i = 0; i < allAgents.length; i++) {
      const a = allAgents[i];
      if (a.team === this.team) {
        this.teammates.push(a);
        this.ensureOrder(a.id);
      } else {
        this.opponents.push(a);
      }
    }
  }

  private selectChaserAndPresser(ball: BallContext, isActivePlay: boolean): void {
    if (!isActivePlay) {
      this.designatedChaserId = null;
      this.designatedPresserId = null;
      this.chaserLockTimer = 0;
      this.presserLockTimer = 0;
      return;
    }

    if (ball.possession === 'none') {
      // Stop defensive pressing immediately once ball becomes free
      this.designatedPresserId = null;
      this.presserLockTimer = 0;

      const prevChaserId = this.designatedChaserId;

      // Priority 1: if a pass is actively in flight to one of our teammates, lock them to collect it
      if (ball.intendedReceiverId && ball.elapsedSeconds - ball.lastPassTime < 3.2) {
        for (let i = 0; i < this.teammates.length; i++) {
          const m = this.teammates[i];
          if (m.id === ball.intendedReceiverId && !m.hasBall) {
            this.designatedChaserId = m.id;
            this.chaserLockTimer = CHASER_LOCK_DURATION;
            return;
          }
        }
      }

      // Check whether the currently locked chaser is still eligible
      let currentValid: PlayerAgentView | null = null;
      if (prevChaserId) {
        for (let i = 0; i < this.teammates.length; i++) {
          const m = this.teammates[i];
          if (m.id === prevChaserId && !m.isGoalkeeper && !m.hasBall) {
            const justThrew = ball.lastThrowerId === m.id && ball.elapsedSeconds - ball.lastThrowTime < 0.85;
            if (!justThrew) {
              currentValid = m;
            }
            break;
          }
        }
      }

      // Reachability-weighted loose-ball interceptor selection (distance / speed + turn alignment + hysteresis)
      let bestId: string | null = null;
      let bestCost = Infinity;

      for (let i = 0; i < this.teammates.length; i++) {
        const mate = this.teammates[i];
        if (mate.isGoalkeeper || mate.hasBall) continue;
        const justThrew = ball.lastThrowerId === mate.id && ball.elapsedSeconds - ball.lastThrowTime < 0.85;
        if (justThrew) continue;

        const dx = ball.x - mate.x;
        const dz = ball.z - mate.z;
        const d = Math.hypot(dx, dz);
        const speed = getAssumedSpeed(mate);
        const fwdDot = d > 0.15 ? (Math.sin(mate.yaw) * dx + Math.cos(mate.yaw) * dz) / d : 1;
        const turnPenalty = (1 - THREE.MathUtils.clamp(fwdDot, -1, 1)) * 0.32;
        let reachCost = d / speed + turnPenalty;

        // Soft priority for human when close so AI teammates do not crowd them off a loose ball
        if (mate.isHuman) {
          reachCost -= 0.42;
        }
        // Genuine hysteresis bonus for the already-assigned interceptor (prevents target ping-pong)
        if (mate.id === prevChaserId) {
          reachCost -= CHASER_HYSTERESIS_BONUS / speed;
          if (this.chaserLockTimer > 0) {
            reachCost -= 0.65;
          }
        }

        if (reachCost < bestCost) {
          bestCost = reachCost;
          bestId = mate.id;
        }
      }

      if (bestId !== prevChaserId) {
        if (!currentValid || this.chaserLockTimer <= 0) {
          this.designatedChaserId = bestId;
          this.chaserLockTimer = CHASER_LOCK_DURATION;
        }
      } else {
        this.designatedChaserId = prevChaserId;
      }
    } else if (ball.possession === this.team) {
      // Our team holds the ball: immediately stop all loose-ball chasing & pressing
      this.designatedChaserId = null;
      this.designatedPresserId = null;
      this.chaserLockTimer = 0;
      this.presserLockTimer = 0;
    } else {
      // Opponent holds the ball: stop loose-ball chasing and pick ONE primary presser
      this.designatedChaserId = null;
      this.chaserLockTimer = 0;

      const prevPresserId = this.designatedPresserId;
      let carrier: PlayerAgentView | null = null;
      for (let i = 0; i < this.opponents.length; i++) {
        if (this.opponents[i].id === ball.carrierId) {
          carrier = this.opponents[i];
          break;
        }
      }
      if (!carrier) {
        this.designatedPresserId = null;
        return;
      }

      let currentValid = false;
      let bestId: string | null = null;
      let bestScore = Infinity;

      for (let i = 0; i < this.teammates.length; i++) {
        const mate = this.teammates[i];
        if (mate.isGoalkeeper || mate.isHuman) continue;
        if (mate.id === prevPresserId) currentValid = true;

        const d = Math.hypot(mate.x - carrier.x, mate.z - carrier.z);
        let score = d - (d < 5.5 ? this.activeModifiers.presserScoreBonus * 0.45 : 0);
        // Center Defender anchors against opponent Center Forward unless carrier is right next to them
        if (mate.position === 'center_defender' && carrier.position !== 'center_forward' && d > 3.0) {
          score += 3.6;
        }
        // Genuine hysteresis + lock prevents defender ping-pong
        if (mate.id === prevPresserId) {
          score -= PRESSER_HYSTERESIS_BONUS;
          if (this.presserLockTimer > 0) {
            score -= 1.2;
          }
        }
        if (score < bestScore) {
          bestScore = score;
          bestId = mate.id;
        }
      }

      if (bestId !== prevPresserId) {
        if (!currentValid || this.presserLockTimer <= 0) {
          this.designatedPresserId = bestId;
          this.presserLockTimer = PRESSER_LOCK_DURATION;
        }
      }
    }
  }

  private selectSupportReceiver(ball: BallContext, isActivePlay: boolean): void {
    this.supportReceiverId = null;
    if (!isActivePlay || ball.possession !== this.team) return;

    let carrier: PlayerAgentView | null = null;
    for (let i = 0; i < this.teammates.length; i++) {
      if (this.teammates[i].id === ball.carrierId) {
        carrier = this.teammates[i];
        break;
      }
    }
    if (!carrier) return;

    const oppGoalX = getOpponentGoalX(this.team);
    const carrierGoalDist = Math.abs(oppGoalX - carrier.x);

    let bestId: string | null = null;
    let bestScore = -Infinity;
    for (let i = 0; i < this.teammates.length; i++) {
      const mate = this.teammates[i];
      if (mate.id === carrier.id || mate.isGoalkeeper || mate.isHuman) continue;
      const dist = Math.hypot(mate.x - carrier.x, mate.z - carrier.z);
      if (dist < 2.2 || dist > 10.8) continue;

      let minOpp = 99;
      for (let j = 0; j < this.opponents.length; j++) {
        const od = Math.hypot(this.opponents[j].x - mate.x, this.opponents[j].z - mate.z);
        if (od < minOpp) minOpp = od;
      }

      const mateGoalDist = Math.abs(oppGoalX - mate.x);
      const forwardSupportBonus = mateGoalDist < carrierGoalDist ? 0.55 : 0;
      const idealDistScore = -Math.abs(dist - 5.8) * 0.4;
      const opennessScore = Math.min(minOpp, 4.5) * 0.7;
      const score = idealDistScore + opennessScore + forwardSupportBonus;
      if (score > bestScore) {
        bestScore = score;
        bestId = mate.id;
      }
    }
    this.supportReceiverId = bestId;
  }

  private assignDefensiveMarks(ball: BallContext): void {
    this.markAssignments.clear();
    this.unmatchedOpponents.length = 0;

    for (let i = 0; i < this.opponents.length; i++) {
      const opp = this.opponents[i];
      if (!opp.isGoalkeeper) {
        this.unmatchedOpponents.push(opp);
      }
    }

    // Rule 1: Center Defender ALWAYS locks onto opponent Center Forward first
    for (let i = 0; i < this.teammates.length; i++) {
      const mate = this.teammates[i];
      if (mate.position !== 'center_defender') continue;
      let cfIdx = -1;
      for (let j = 0; j < this.unmatchedOpponents.length; j++) {
        if (this.unmatchedOpponents[j].position === 'center_forward') {
          cfIdx = j;
          break;
        }
      }
      if (cfIdx >= 0) {
        this.markAssignments.set(mate.id, this.unmatchedOpponents[cfIdx]);
        this.unmatchedOpponents.splice(cfIdx, 1);
      }
      break;
    }

    // Rule 2: Remaining field defenders take nearest unmatched opponent in their lateral lane
    for (let i = 0; i < this.teammates.length; i++) {
      const mate = this.teammates[i];
      if (mate.isGoalkeeper || mate.isHuman || this.markAssignments.has(mate.id)) continue;
      if (this.unmatchedOpponents.length === 0) break;

      let bestIdx = 0;
      let bestCost = Infinity;
      for (let j = 0; j < this.unmatchedOpponents.length; j++) {
        const opp = this.unmatchedOpponents[j];
        const dist = Math.hypot(opp.x - mate.x, opp.z - mate.z);
        const laneMismatch = Math.abs(opp.z - mate.z) * 0.45;
        const carrierBonus = opp.id === ball.carrierId ? -0.8 : 0;
        const cost = dist + laneMismatch + carrierBonus;
        if (cost < bestCost) {
          bestCost = cost;
          bestIdx = j;
        }
      }

      this.markAssignments.set(mate.id, this.unmatchedOpponents[bestIdx]);
      this.unmatchedOpponents.splice(bestIdx, 1);
    }
  }

  private computeAllOrders(ball: BallContext, isActivePlay: boolean): void {
    const ownGoalX = getOwnGoalX(this.team);
    const oppGoalX = getOpponentGoalX(this.team);
    const atkDir = getAttackDirectionX(this.team);
    const leftZ = getLeftZSign(this.team);
    const mods = this.activeModifiers;
    const adaptive = this.adaptiveTracker.getSnapshot();

    let teamCarrier: PlayerAgentView | null = null;
    let oppCarrier: PlayerAgentView | null = null;
    if (ball.carrierId) {
      for (let i = 0; i < this.teammates.length; i++) {
        if (this.teammates[i].id === ball.carrierId) {
          teamCarrier = this.teammates[i];
          break;
        }
      }
      if (!teamCarrier) {
        for (let i = 0; i < this.opponents.length; i++) {
          if (this.opponents[i].id === ball.carrierId) {
            oppCarrier = this.opponents[i];
            break;
          }
        }
      }
    }

    for (let i = 0; i < this.teammates.length; i++) {
      const mate = this.teammates[i];
      const order = this.ensureOrder(mate.id);

      // Compute nearest opponent awareness
      let minOppDist = 99;
      for (let j = 0; j < this.opponents.length; j++) {
        const opp = this.opponents[j];
        const od = Math.hypot(opp.x - mate.x, opp.z - mate.z);
        if (od < minOppDist) minOppDist = od;
      }
      order.nearestOpponentDist = minOppDist;
      order.ballDist = Math.hypot(ball.x - mate.x, ball.z - mate.z);
      order.isBallChaser = mate.id === this.designatedChaserId;
      order.isPrimaryPresser = mate.id === this.designatedPresserId;
      order.isSupportReceiver = mate.id === this.supportReceiverId;
      order.teamPhase = this.phase;
      order.attackStrategy = mods.attackStrategy;
      order.defenseStrategy = mods.defenseStrategy;

      const marked = this.markAssignments.get(mate.id) ?? null;
      order.markedOpponentId = marked ? marked.id : null;

      if (mate.isGoalkeeper) {
        order.mode = 'goalkeeper';
        order.priority = 10;
        order.faceX = ball.x;
        order.faceZ = ball.z;
        order.targetX = ownGoalX + atkDir * 1.2;
        order.targetZ = THREE.MathUtils.clamp(ball.z * 0.52, -1.52, 1.52);
        order.arriveRadius = 0.25;
        continue;
      }

      if (!isActivePlay) {
        computeFormationAnchor(this.formation, 'neutral', mate.position, this.team, this._neutralAnchor);
        order.targetX = this._neutralAnchor.x;
        order.targetZ = this._neutralAnchor.z;
        order.faceX = ball.x;
        order.faceZ = ball.z;
        order.arriveRadius = 0.45;
        order.priority = 1;
        order.mode = 'neutral';
        continue;
      }

      // Loose ball chase for the single designated interceptor
      if (ball.possession === 'none' && order.isBallChaser) {
        order.targetX = THREE.MathUtils.clamp(ball.x + ball.vx * 0.26, -POOL_CLAMP_X, POOL_CLAMP_X);
        order.targetZ = THREE.MathUtils.clamp(ball.z + ball.vz * 0.26, -POOL_CLAMP_Z, POOL_CLAMP_Z);
        order.faceX = ball.x;
        order.faceZ = ball.z;
        order.arriveRadius = 0.45;
        order.priority = 9;
        order.mode = 'chase';
        continue;
      }

      // Blend base formation anchors smoothly across neutral -> attack / defense
      computeFormationAnchor(this.formation, 'neutral', mate.position, this.team, this._neutralAnchor);
      computeFormationAnchor(this.formation, 'attack', mate.position, this.team, this._attackAnchor);
      computeFormationAnchor(this.formation, 'defense', mate.position, this.team, this._defenseAnchor);

      const neutralWeight = Math.max(0, 1 - this.attackBlend - this.defenseBlend);
      let tx =
        this._neutralAnchor.x * neutralWeight +
        this._attackAnchor.x * this.attackBlend +
        this._defenseAnchor.x * this.defenseBlend;
      let tz =
        this._neutralAnchor.z * neutralWeight +
        this._attackAnchor.z * this.attackBlend +
        this._defenseAnchor.z * this.defenseBlend;

      if (this.phase === 'attack') {
        // Role-based + strategy-driven attacking intelligence (3-3 spacing, triangles, cuts)
        order.mode = 'attack';
        order.priority = 5;
        const ballOnLeft = ball.z * leftZ > 0.8;
        const ballOnRight = ball.z * leftZ < -0.8;
        const t = this.elapsedClock + mate.capNumber * 1.15;

        if (mate.position === 'center_forward') {
          const cfDist =
            mods.attackStrategy === 'central_attack'
              ? 2.45
              : mods.attackStrategy === 'possession_attack'
                ? 3.35
                : mods.attackStrategy === 'fast_attack'
                  ? 2.55
                  : 2.75;
          tx = oppGoalX - atkDir * (cfDist + Math.sin(t * 0.55) * 0.35);
          tz = THREE.MathUtils.clamp(ball.z * 0.24, -1.65, 1.65);
        } else if (mate.position === 'left_wing') {
          tx += atkDir * ((ballOnRight ? 0.55 : -0.15) - mods.attackDepthShift * 0.55);
          const wingZ = (ballOnRight ? 5.85 : 7.15) * mods.wingSpreadScale;
          tz = wingZ * leftZ;
        } else if (mate.position === 'right_wing') {
          tx += atkDir * ((ballOnLeft ? 0.55 : -0.15) - mods.attackDepthShift * 0.55);
          const wingZ = (ballOnLeft ? 5.85 : 7.15) * mods.wingSpreadScale;
          tz = -wingZ * leftZ;
        } else if (mate.position === 'driver_left') {
          const cutWave = Math.max(0, Math.sin(t * 0.5));
          tx += atkDir * (cutWave * 1.45 - mods.attackDepthShift * 0.8);
          tz -= leftZ * (cutWave * 1.2 + mods.driverInwardOffset);
        } else if (mate.position === 'driver_right') {
          const cutWave = Math.max(0, Math.sin(t * 0.5 + Math.PI * 0.9));
          tx += atkDir * (cutWave * 1.45 - mods.attackDepthShift * 0.8);
          tz += leftZ * (cutWave * 1.2 + mods.driverInwardOffset);
        } else if (mate.position === 'center_defender') {
          // High outlet / counter-prevention point of 3-3 attack
          const cdShift =
            mods.attackStrategy === 'fast_attack'
              ? atkDir * 0.9
              : mods.attackStrategy === 'possession_attack'
                ? -atkDir * 1.15
                : 0;
          tx = THREE.MathUtils.clamp(tx + (ball.x - tx) * 0.14 + cdShift, -POOL_CLAMP_X, POOL_CLAMP_X);
          tz = THREE.MathUtils.clamp(ball.z * 0.32, -3.4, 3.4);
        }

        // Designated support receiver steps out of defender shadow to open a crisp passing triangle
        if (teamCarrier && mate.id === this.supportReceiverId) {
          let blocker: PlayerAgentView | null = null;
          let minLane = 1.45;
          for (let j = 0; j < this.opponents.length; j++) {
            const opp = this.opponents[j];
            if (opp.isGoalkeeper) continue;
            const seg = pointToSegmentDistance(opp.x, opp.z, teamCarrier.x, teamCarrier.z, tx, tz);
            if (seg < minLane) {
              minLane = seg;
              blocker = opp;
            }
          }
          if (blocker) {
            const dirX = tx - teamCarrier.x;
            const dirZ = tz - teamCarrier.z;
            const len = Math.max(0.5, Math.hypot(dirX, dirZ));
            const perpX = -dirZ / len;
            const perpZ = dirX / len;
            const sideSign = ((blocker.x - tx) * perpX + (blocker.z - tz) * perpZ) >= 0 ? -1 : 1;
            tx += perpX * sideSign * 1.4;
            tz += perpZ * sideSign * 1.4;
          }
          // Guarantee healthy receiving distance & support outlet when carrier is pressured
          const dcX = tx - teamCarrier.x;
          const dcZ = tz - teamCarrier.z;
          const dc = Math.hypot(dcX, dcZ);
          if (dc > 0.05 && dc < MIN_CARRIER_SUPPORT_SPACING + 0.65) {
            tx = teamCarrier.x + (dcX / dc) * (MIN_CARRIER_SUPPORT_SPACING + 0.65);
            tz = teamCarrier.z + (dcZ / dc) * (MIN_CARRIER_SUPPORT_SPACING + 0.65);
          } else if (dc > 7.5) {
            let carrierOppDist = 99;
            for (let j = 0; j < this.opponents.length; j++) {
              const opp = this.opponents[j];
              if (opp.isGoalkeeper) continue;
              const od = Math.hypot(opp.x - teamCarrier.x, opp.z - teamCarrier.z);
              if (od < carrierOppDist) carrierOppDist = od;
            }
            if (carrierOppDist < 2.95) {
              tx = teamCarrier.x + (dcX / dc) * 5.4;
              tz = teamCarrier.z + (dcZ / dc) * 5.4;
            }
          }
        }

        tx = THREE.MathUtils.clamp(tx + ball.x * 0.08, -POOL_CLAMP_X, POOL_CLAMP_X);
        tz = THREE.MathUtils.clamp(tz, -POOL_CLAMP_Z, POOL_CLAMP_Z);
        order.faceX = ball.x;
        order.faceZ = ball.z;
        order.arriveRadius = 0.72;
      } else if (this.phase === 'defense') {
        if (order.isPrimaryPresser && oppCarrier) {
          // Close down ball carrier goal-side at strategy presser distance
          const dirToGoalX = ownGoalX - oppCarrier.x;
          const dirToGoalZ = 0 - oppCarrier.z;
          const len = Math.max(0.5, Math.hypot(dirToGoalX, dirToGoalZ));
          tx = oppCarrier.x + (dirToGoalX / len) * mods.presserDistance;
          tz = oppCarrier.z + (dirToGoalZ / len) * mods.presserDistance;
          order.mode = 'press';
          order.priority = 8;
          order.arriveRadius = 0.45;
        } else if (mate.position === 'center_defender') {
          // Always guard the dangerous central pit directly between opponent CF and our goal
          const cfOpp = marked && marked.position === 'center_forward' ? marked : null;
          const pitBuffer = Math.max(0.92, 1.25 - adaptive.centerEntryThreat * 0.28);
          if (cfOpp) {
            const dxG = ownGoalX - cfOpp.x;
            const dzG = 0 - cfOpp.z;
            const len = Math.max(0.5, Math.hypot(dxG, dzG));
            tx = THREE.MathUtils.clamp(cfOpp.x + (dxG / len) * pitBuffer, -POOL_CLAMP_X, POOL_CLAMP_X);
            tz = THREE.MathUtils.clamp(cfOpp.z + (dzG / len) * pitBuffer, -4.2, 4.2);
            if (this.team === 'home') tx = Math.min(tx, -3.5);
            else tx = Math.max(tx, 3.5);
          } else {
            tx = this._defenseAnchor.x;
            tz = THREE.MathUtils.clamp(ball.z * 0.25, -2.5, 2.5);
          }
          order.mode = 'mark';
          order.priority = 7;
          order.arriveRadius = 0.55;
        } else if (marked && Math.abs(marked.x - ownGoalX) < 13.2) {
          // Strategy-weighted defensive marking + compactness + passing lane shading
          const goalSideX = marked.x + Math.sign(ownGoalX - marked.x) * 1.3;
          const goalSideZ = THREE.MathUtils.lerp(marked.z, 0, 0.14 + mods.defenderCompactness * 0.45);
          tx = THREE.MathUtils.lerp(this._defenseAnchor.x, goalSideX, mods.defenderManWeight);
          tz = THREE.MathUtils.lerp(
            this._defenseAnchor.z,
            goalSideZ,
            THREE.MathUtils.clamp(mods.defenderManWeight + 0.06, 0.35, 0.88),
          );

          // Compact defensive squeeze toward central pit when configured or opponent targets pit
          const compactPull = Math.min(0.45, mods.defenderCompactness + adaptive.centerEntryThreat * 0.18);
          tz = THREE.MathUtils.lerp(tz, 0, compactPull * 0.48);

          // Adaptive overload shading toward opponent's dominant attacking wing
          if (adaptive.dominantAttackZSign !== 0 && adaptive.sideConcentration > 0.25) {
            tz += adaptive.dominantAttackZSign * adaptive.sideConcentration * 0.65;
          }

          // Active passing-lane shading: step slightly onto the carrier->receiver lane (stronger on hot repeated passes)
          if (oppCarrier && oppCarrier.id !== marked.id) {
            const hotBoost = adaptive.hotPassTargetId === marked.id ? adaptive.hotPassWeight * 0.55 : 0;
            const shadeAmt = THREE.MathUtils.clamp(mods.laneShadeWeight * 0.5 + hotBoost, 0, 0.72);
            const laneMidX = THREE.MathUtils.lerp(marked.x, oppCarrier.x, 0.28);
            const laneMidZ = THREE.MathUtils.lerp(marked.z, oppCarrier.z, 0.28);
            tx = THREE.MathUtils.lerp(tx, laneMidX, shadeAmt * 0.55);
            tz = THREE.MathUtils.lerp(tz, laneMidZ, shadeAmt * 0.55);
          }

          order.mode = 'mark';
          order.priority = 6;
          order.arriveRadius = 0.6;
        } else {
          tx = this._defenseAnchor.x + (ball.x - ownGoalX) * 0.12;
          tz = this._defenseAnchor.z + ball.z * 0.22;
          if (adaptive.dominantAttackZSign !== 0 && adaptive.sideConcentration > 0.25) {
            tz += adaptive.dominantAttackZSign * adaptive.sideConcentration * 0.55;
          }
          order.mode = 'defense';
          order.priority = 5;
          order.arriveRadius = 0.65;
        }
        order.faceX = ball.x;
        order.faceZ = ball.z;
      } else {
        // Loose ball, non-chaser: shift calmly with ball inside balanced 3-3 shape
        tx = this._neutralAnchor.x + ball.x * 0.22;
        tz = this._neutralAnchor.z + ball.z * 0.18;
        order.mode = 'neutral';
        order.priority = 3;
        order.faceX = ball.x;
        order.faceZ = ball.z;
        order.arriveRadius = 0.65;
      }

      // Anti-clumping repulsion from teammates and extra margin around ball carrier
      for (let j = 0; j < this.teammates.length; j++) {
        const other = this.teammates[j];
        if (other.id === mate.id || other.isGoalkeeper) continue;
        const minSpace = other.id === ball.carrierId ? MIN_CARRIER_SUPPORT_SPACING : MIN_TARGET_TEAMMATE_SPACING;
        const dx = tx - other.x;
        const dz = tz - other.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.01 && dist < minSpace) {
          const push = (minSpace - dist) * 0.48;
          tx += (dx / dist) * push;
          tz += (dz / dist) * push;
        }
      }

      const clampedX = THREE.MathUtils.clamp(tx, -POOL_CLAMP_X, POOL_CLAMP_X);
      const clampedZ = THREE.MathUtils.clamp(tz, -POOL_CLAMP_Z, POOL_CLAMP_Z);
      const isUrgent = order.mode === 'press';
      const shiftDist = Math.hypot(clampedX - order.targetX, clampedZ - order.targetZ);
      if (isUrgent || shiftDist > 0.32 || (order.targetX === 0 && order.targetZ === 0)) {
        order.targetX = clampedX;
        order.targetZ = clampedZ;
      }
    }
  }

  /**
   * Computes raw shooting quality score for any field player (used both to evaluate the
   * carrier's own shot and to check whether an open teammate has a much better shot).
   */
  private scoreShotForPlayer(
    shooter: PlayerAgentView,
    allAgents: readonly PlayerAgentView[],
  ): {
    score: number;
    distToGoal: number;
    angleRatio: number;
    blocked: boolean;
    facingDot: number;
    nearestOppDist: number;
    targetX: number;
    targetY: number;
    targetZ: number;
    recommendedPower: number;
    reason: string;
  } {
    const oppGoalX = getOpponentGoalX(this.team);
    const dxG = oppGoalX - shooter.x;
    const dzG = -shooter.z;
    const distToGoal = Math.hypot(dxG, dzG);

    let oppKeeperZ = 0;
    for (let i = 0; i < allAgents.length; i++) {
      const a = allAgents[i];
      if (a.team !== this.team && a.isGoalkeeper) {
        oppKeeperZ = a.z;
        break;
      }
    }

    // Aim decisively into open cage corner away from goalkeeper
    const aimZ = oppKeeperZ >= 0 ? -1.12 : 1.12;
    const aimY = shooter.position === 'center_forward' ? 0.52 : distToGoal > 7.5 ? 0.66 : 0.6;

    // 1. Check defender blocks along the ENTIRE shot ray and nearest shooting space
    let blocked = false;
    let nearestOppDist = 99;
    let shotLanePenalty = 0;
    for (let i = 0; i < allAgents.length; i++) {
      const other = allAgents[i];
      if (other.team === this.team || other.isGoalkeeper) continue;
      const dToOpp = Math.hypot(other.x - shooter.x, other.z - shooter.z);
      if (dToOpp < nearestOppDist) nearestOppDist = dToOpp;

      const lineDist = pointToSegmentDistance(
        other.x,
        other.z,
        shooter.x,
        shooter.z,
        oppGoalX,
        aimZ,
      );
      if (dToOpp < 2.6 && lineDist < 0.72) {
        blocked = true;
      } else if (lineDist < 0.95 && Math.sign(other.x - shooter.x) === Math.sign(dxG)) {
        shotLanePenalty += (0.95 - lineDist) * 1.1;
      }
    }

    // 2. Shooting angle ratio (0 = dead center, >1.4 = acute wing angle)
    const angleRatio = Math.abs(shooter.z) / Math.max(1.0, Math.abs(dxG));

    // 3. Body orientation toward opponent goal (dot product of forward vector and goal dir)
    const fwdX = Math.sin(shooter.yaw);
    const fwdZ = Math.cos(shooter.yaw);
    const lenG = Math.max(0.1, distToGoal);
    const facingDot = (fwdX * dxG + fwdZ * dzG) / lenG;

    // 4. Role finishing skill & composite deterministic score
    const roleBonus =
      shooter.position === 'center_forward'
        ? 0.35
        : shooter.position === 'driver_left' || shooter.position === 'driver_right'
          ? 0.2
          : shooter.position === 'center_defender'
            ? -0.25
            : 0.0;

    const rangeBonus =
      shooter.position === 'center_forward'
        ? THREE.MathUtils.clamp((7.2 - distToGoal) * 0.45, -2.5, 2.5)
        : THREE.MathUtils.clamp((9.8 - distToGoal) * 0.32, -2.5, 2.5);
    const anglePenalty = Math.max(0, angleRatio - 0.85) * 1.8;
    const spaceBonus = THREE.MathUtils.clamp((nearestOppDist - 1.35) * 0.55, -1.2, 1.4);
    const keeperOpenBonus = Math.min(Math.abs(aimZ - oppKeeperZ), 1.6) * 0.44;
    const orientationPenalty = facingDot < 0.15 ? 1.1 : facingDot < 0.5 ? 0.4 : 0;

    const score =
      rangeBonus + spaceBonus + keeperOpenBonus + roleBonus - anglePenalty - shotLanePenalty - orientationPenalty;

    const recommendedPower = THREE.MathUtils.clamp(
      shooter.position === 'center_forward' && distToGoal < 4.5
        ? 0.62
        : 0.54 + (distToGoal - 4.0) * 0.05 + (score > 1.7 ? 0.14 : 0),
      0.46,
      0.94,
    );

    let reason = 'clear_look';
    if (blocked) reason = 'blocked_by_defender';
    else if (distToGoal > 10.0) reason = 'too_far';
    else if (angleRatio >= 1.35 && distToGoal >= 5.6) reason = 'poor_angle';
    else if (facingDot < -0.25) reason = 'facing_away';

    return {
      score,
      distToGoal,
      angleRatio,
      blocked,
      facingDot,
      nearestOppDist,
      targetX: oppGoalX,
      targetY: aimY,
      targetZ: aimZ,
      recommendedPower,
      reason,
    };
  }

  /**
   * Tactical multi-factor shooting evaluation:
   * checks distance, angle, goalkeeper position, defensive blockers, space,
   * body orientation, active attack strategy threshold, and whether a teammate has a cleaner shot.
   */
  public evaluateShotOpportunity(
    carrier: PlayerAgentView,
    allAgents: readonly PlayerAgentView[],
  ): ShotEvaluation {
    const mine = this.scoreShotForPlayer(carrier, allAgents);
    const maxShotRange =
      carrier.position === 'center_forward'
        ? 7.2
        : carrier.position === 'driver_left' || carrier.position === 'driver_right'
          ? 10.0
          : 9.4;

    if (mine.blocked) {
      return {
        shouldShoot: false,
        score: mine.score,
        targetX: mine.targetX,
        targetY: mine.targetY,
        targetZ: mine.targetZ,
        recommendedPower: mine.recommendedPower,
        reason: 'blocked_by_defender',
      };
    }
    if (mine.distToGoal > maxShotRange) {
      return {
        shouldShoot: false,
        score: mine.score,
        targetX: mine.targetX,
        targetY: mine.targetY,
        targetZ: mine.targetZ,
        recommendedPower: mine.recommendedPower,
        reason: 'too_far',
      };
    }
    if (mine.angleRatio >= 1.35 && mine.distToGoal >= 6.0) {
      return {
        shouldShoot: false,
        score: mine.score,
        targetX: mine.targetX,
        targetY: mine.targetY,
        targetZ: mine.targetZ,
        recommendedPower: mine.recommendedPower,
        reason: 'poor_angle',
      };
    }

    const requiredScore = 0.85 + this.activeModifiers.shotThresholdDelta;
    if (mine.score < requiredScore) {
      return {
        shouldShoot: false,
        score: mine.score,
        targetX: mine.targetX,
        targetY: mine.targetY,
        targetZ: mine.targetZ,
        recommendedPower: mine.recommendedPower,
        reason: mine.reason,
      };
    }

    // Check if an unblocked teammate has a decisively better shot opportunity AND a clean pass lane
    const passEval = this.evaluatePassOptions(carrier, allAgents);
    if (passEval.target && passEval.lanePenalty < 0.75) {
      const mateShot = this.scoreShotForPlayer(passEval.target, allAgents);
      if (!mateShot.blocked && mateShot.distToGoal <= 9.5 && mateShot.score > mine.score + 1.15) {
        return {
          shouldShoot: false,
          score: mine.score,
          targetX: mine.targetX,
          targetY: mine.targetY,
          targetZ: mine.targetZ,
          recommendedPower: mine.recommendedPower,
          reason: 'teammate_better_shot',
        };
      }
    }

    return {
      shouldShoot: true,
      score: mine.score,
      targetX: mine.targetX,
      targetY: mine.targetY,
      targetZ: mine.targetZ,
      recommendedPower: mine.recommendedPower,
      reason: 'clear_look',
    };
  }

  /**
   * Multi-factor patient passing evaluator returning null target when no genuinely safe,
   * well-positioned, tactically valuable pass exists (keeping possession instead).
   * Checks lead trajectories, lane obstruction, teammate readiness, and strategy modifiers.
   */
  public evaluatePassOptions(
    passer: PlayerAgentView,
    allAgents: readonly PlayerAgentView[],
    elapsedSeconds = this.elapsedClock,
    holdDurationSeconds = 0,
  ): PassEvaluation {
    // Respect minimum team-wide interval between consecutive passes (prevents hot-potato loops)
    if (!passer.isGoalkeeper && elapsedSeconds - this.lastTeamPassTime < POSSESSION_TIMING_CONFIG.minTeamPassIntervalSeconds) {
      return {
        target: null,
        score: -999,
        lanePenalty: 0,
        reason: 'team_pass_cooldown',
      };
    }

    const oppGoalX = getOpponentGoalX(this.team);
    const atkDir = getAttackDirectionX(this.team);
    const myGoalDist = Math.abs(oppGoalX - passer.x);
    const mods = this.activeModifiers;

    // Measure passer's current pressure (heavy pressure lowers patience requirement for safe outlets)
    let passerPressureDist = 99;
    for (let i = 0; i < allAgents.length; i++) {
      const opp = allAgents[i];
      if (opp.team === this.team || opp.isGoalkeeper) continue;
      const d = Math.hypot(opp.x - passer.x, opp.z - passer.z);
      if (d < passerPressureDist) passerPressureDist = d;
    }

    const underHeavyPressure = passerPressureDist < 2.25;
    const isExtendedHold = holdDurationSeconds >= POSSESSION_TIMING_CONFIG.maxEvalWindowSeconds;
    const pingPongActive =
      elapsedSeconds - this.lastTeamPassTime < POSSESSION_TIMING_CONFIG.pingPongBlockSeconds &&
      this.lastPassReceiverId === passer.id;

    let best: PlayerAgentView | null = null;
    let bestScore = -999;
    let bestLanePenalty = 99;

    for (let i = 0; i < allAgents.length; i++) {
      const mate = allAgents[i];
      if (mate.id === passer.id || mate.team !== this.team || mate.isGoalkeeper) continue;

      const dist = Math.hypot(mate.x - passer.x, mate.z - passer.z);
      if (dist < 2.6 || dist > 13.5) continue;

      // Rapid ping-pong prevention: avoid passing straight back to the player who just fed us
      if (pingPongActive && mate.id === this.lastPasserId && !underHeavyPressure) {
        const mateShot = this.scoreShotForPlayer(mate, allAgents);
        if (mateShot.blocked || mateShot.score < 1.8) {
          continue;
        }
      }

      // Predict receiver's natural swim lead point for lane interception checking
      const leadX = THREE.MathUtils.clamp(mate.x + mate.vx * 0.34, -POOL_CLAMP_X, POOL_CLAMP_X);
      const leadZ = THREE.MathUtils.clamp(mate.z + mate.vz * 0.34, -POOL_CLAMP_Z, POOL_CLAMP_Z);

      let minOppDist = 99;
      let lanePenalty = 0;
      let minMateDist = 99;

      for (let j = 0; j < allAgents.length; j++) {
        const other = allAgents[j];
        if (other.id === mate.id || other.id === passer.id) continue;
        if (other.team === this.team) {
          if (!other.isGoalkeeper) {
            const md = Math.hypot(other.x - mate.x, other.z - mate.z);
            if (md < minMateDist) minMateDist = md;
          }
          continue;
        }

        const od = Math.hypot(other.x - leadX, other.z - leadZ);
        if (od < minOppDist) minOppDist = od;

        if (!other.isGoalkeeper) {
          const segDist = pointToSegmentDistance(other.x, other.z, passer.x, passer.z, leadX, leadZ);
          if (segDist < 1.25) {
            lanePenalty += (1.25 - segDist) * 3.0;
          }
        }
      }

      // Hard safety cutoffs: blocked lane, smothered receiver, or clustered teammates
      if (lanePenalty >= MAX_PASS_LANE_PENALTY) continue;
      if (minOppDist < 1.15 && mate.position !== 'center_forward') continue;
      if (minMateDist < MIN_RECEIVER_TEAMMATE_SPACING && !underHeavyPressure) continue;

      const mateGoalDist = Math.abs(oppGoalX - leadX);
      let score = (myGoalDist - mateGoalDist) * 0.65 - Math.abs(dist - 6.4) * 0.14;
      score += Math.min(minOppDist, 5.0) * 0.85 - lanePenalty * 1.2;

      // Receiver readiness & cutting momentum check
      const mateOrder = this.orders.get(mate.id);
      if (mateOrder) {
        const distToAnchor = Math.hypot(mateOrder.targetX - mate.x, mateOrder.targetZ - mate.z);
        if (distToAnchor <= 1.65) {
          score += 0.65;
        } else if (distToAnchor > 3.2 && !underHeavyPressure) {
          score -= 0.75;
        }
      }

      // Reward teammates swimming cleanly forward into open space
      const forwardCutSpeed = mate.vx * atkDir;
      if (forwardCutSpeed > 0.7 && minOppDist > 2.0) {
        score += 0.45;
      }

      if (underHeavyPressure && minOppDist > 2.2) {
        score += 1.05;
      }
      if (isExtendedHold && mateGoalDist < myGoalDist - 0.8) {
        score += 0.35;
      }

      // Role & Strategy synergy
      if (passer.isGoalkeeper) {
        if (
          mate.position === 'left_wing' ||
          mate.position === 'right_wing' ||
          mate.position === 'driver_left' ||
          mate.position === 'driver_right'
        ) {
          score += 1.8;
        }
        if (Math.abs(mate.x - passer.x) > 10.8) score -= 1.0;
      } else {
        if (mate.position === 'center_forward' && minOppDist > 1.45 && mateGoalDist < 6.2) {
          score += mods.attackStrategy === 'central_attack' ? 2.05 : 1.55;
        } else if (
          (mate.position === 'left_wing' || mate.position === 'right_wing') &&
          Math.abs(mate.z - passer.z) > 4.2 &&
          minOppDist > 2.0
        ) {
          score += mods.attackStrategy === 'wide_attack' ? 1.35 : 0.9;
        }

        if (mods.attackStrategy === 'fast_attack' && mateGoalDist < myGoalDist - 1.5) {
          score += 0.45;
        } else if (mods.attackStrategy === 'possession_attack' && minOppDist < 2.2) {
          score -= 0.35;
        }
      }

      // Readiness bonus for teammates facing the passer/ball
      const toPasserX = passer.x - mate.x;
      const toPasserZ = passer.z - mate.z;
      const mateFacingBall =
        (Math.sin(mate.yaw) * toPasserX + Math.cos(mate.yaw) * toPasserZ) / Math.max(0.1, dist);
      if (mateFacingBall > 0.25) score += 0.4;

      if (mate.isHuman && minOppDist > 1.85 && lanePenalty < 0.7) {
        score += 1.3;
      }

      if (score > bestScore) {
        bestScore = score;
        best = mate;
        bestLanePenalty = lanePenalty;
      }
    }

    const baseReq = underHeavyPressure ? 0.55 : isExtendedHold ? 0.85 : MIN_PASS_SCORE;
    const requiredScore = Math.max(0.35, baseReq + mods.passThresholdDelta);

    if (!best || (!passer.isGoalkeeper && bestScore < requiredScore)) {
      return {
        target: null,
        score: bestScore,
        lanePenalty: bestLanePenalty,
        reason: best ? 'hold_possession_better' : 'no_open_lane',
      };
    }

    return {
      target: best,
      score: bestScore,
      lanePenalty: bestLanePenalty,
      reason: 'open_receiver',
    };
  }

  public chooseBestPassTarget(
    passer: PlayerAgentView,
    allAgents: readonly PlayerAgentView[],
  ): PlayerAgentView | null {
    return this.evaluatePassOptions(passer, allAgents).target;
  }

  /**
   * Intelligent AI defensive steal decision evaluator.
   * Targets ANY opposing carrier (human player, human AI teammate, or opponent AI)
   * while enforcing single-presser teamwork, formation protection, ball height & exposed-hand
   * geometry, approach angle, rear-foul caution, and configurable skill selectivity.
   */
  public evaluateStealOpportunity(
    stealer: PlayerAgentView,
    allAgents: readonly PlayerAgentView[],
    ball: BallContext,
    isActivePlay: boolean,
  ): StealEvaluation {
    if (!isActivePlay || stealer.isGoalkeeper || stealer.isHuman || stealer.hasBall) {
      return { shouldSteal: false, score: -99, reason: 'ineligible_stealer', targetCarrierId: null };
    }

    if (ball.possession === 'none' || ball.possession === this.team || !ball.carrierId) {
      return { shouldSteal: false, score: -99, reason: 'no_opponent_carrier', targetCarrierId: null };
    }

    // Team-wide discipline: one active stealer at a time + spaced cooldown between challenges
    if (this.activeStealerId && this.activeStealerId !== stealer.id) {
      return { shouldSteal: false, score: -99, reason: 'teammate_already_stealing', targetCarrierId: ball.carrierId };
    }
    if (this.teamStealLockTimer > 0) {
      return { shouldSteal: false, score: -99, reason: 'team_steal_cooldown', targetCarrierId: ball.carrierId };
    }

    let carrier: PlayerAgentView | null = null;
    for (let i = 0; i < allAgents.length; i++) {
      if (allAgents[i].id === ball.carrierId) {
        carrier = allAgents[i];
        break;
      }
    }
    if (!carrier || carrier.team === this.team) {
      return { shouldSteal: false, score: -99, reason: 'carrier_not_found', targetCarrierId: null };
    }

    // Keep Center Defender anchored on opponent Center Forward unless CF holds or carrier enters deep pit
    const bodyDist = Math.hypot(carrier.x - stealer.x, carrier.z - stealer.z);
    if (
      stealer.position === 'center_defender' &&
      carrier.position !== 'center_forward' &&
      bodyDist > 2.15
    ) {
      return { shouldSteal: false, score: -99, reason: 'protect_center_pit', targetCarrierId: carrier.id };
    }

    // Only the designated primary presser challenges — unless they are far away (>2.8m) and we are right on the ball
    let presserDist = 99;
    if (this.designatedPresserId && this.designatedPresserId !== stealer.id) {
      for (let i = 0; i < allAgents.length; i++) {
        const a = allAgents[i];
        if (a.id === this.designatedPresserId) {
          presserDist = Math.hypot(a.x - carrier.x, a.z - carrier.z);
          break;
        }
      }
      if (presserDist < 2.85 || bodyDist > 2.05) {
        return { shouldSteal: false, score: -99, reason: 'not_primary_presser', targetCarrierId: carrier.id };
      }
    }

    // Physical challenge distance & realistic water-polo ball height envelope
    const maxDist = Math.min(STEAL_CONFIG.activationMaxRange, this.skillProfile.maxChallengeDistance);
    const ballDist = Math.hypot(ball.x - stealer.x, ball.z - stealer.z);
    if (bodyDist > maxDist || ballDist > STEAL_CONFIG.activationMaxRange + 0.15) {
      return { shouldSteal: false, score: -99, reason: 'too_far', targetCarrierId: carrier.id };
    }
    if (ball.y < -0.05 || ball.y > 1.24) {
      return { shouldSteal: false, score: -99, reason: 'ball_unreachable_height', targetCarrierId: carrier.id };
    }

    // Orientation toward live ball hand position
    const toBallX = ball.x - stealer.x;
    const toBallZ = ball.z - stealer.z;
    const ballHoriz = Math.max(0.05, Math.hypot(toBallX, toBallZ));
    const dirBallX = toBallX / ballHoriz;
    const dirBallZ = toBallZ / ballHoriz;
    const fwdX = Math.sin(stealer.yaw);
    const fwdZ = Math.cos(stealer.yaw);
    const fwdDot = fwdX * dirBallX + fwdZ * dirBallZ;
    if (fwdDot < this.skillProfile.minApproachAngleDot) {
      return { shouldSteal: false, score: -99, reason: 'poor_approach_angle', targetCarrierId: carrier.id };
    }

    // Check rear-attack angle relative to carrier's torso to avoid sloppy behind-the-back fouls
    let behindCarrierDot = 0;
    if (bodyDist > 0.05) {
      const toStealerX = (stealer.x - carrier.x) / bodyDist;
      const toStealerZ = (stealer.z - carrier.z) / bodyDist;
      const carrierBackX = -Math.sin(carrier.yaw);
      const carrierBackZ = -Math.cos(carrier.yaw);
      behindCarrierDot = toStealerX * carrierBackX + toStealerZ * carrierBackZ;
      if (behindCarrierDot >= 0.62 && this.skillProfile.rearFoulCautionWeight >= 0.65) {
        return { shouldSteal: false, score: -99, reason: 'high_foul_risk_from_behind', targetCarrierId: carrier.id };
      }
    }

    // Measure whether the ball hand is exposed toward the stealer vs shielded behind carrier's torso
    const cToBallX = ball.x - carrier.x;
    const cToBallZ = ball.z - carrier.z;
    const cToBallLen = Math.hypot(cToBallX, cToBallZ);
    let exposedDot = 0.25;
    if (cToBallLen > 0.04 && bodyDist > 0.05) {
      const toStealerX = (stealer.x - carrier.x) / bodyDist;
      const toStealerZ = (stealer.z - carrier.z) / bodyDist;
      exposedDot = (cToBallX / cToBallLen) * toStealerX + (cToBallZ / cToBallLen) * toStealerZ;
    }

    // Measure closing momentum & nearby defender congestion
    const closingSpeed = stealer.vx * dirBallX + stealer.vz * dirBallZ;
    let nearbyTeammates = 0;
    for (let i = 0; i < this.teammates.length; i++) {
      const mate = this.teammates[i];
      if (mate.id === stealer.id || mate.isGoalkeeper) continue;
      if (Math.hypot(mate.x - carrier.x, mate.z - carrier.z) < 2.2) {
        nearbyTeammates += 1;
      }
    }

    // Composite tactical steal score
    const distScore = THREE.MathUtils.clamp((maxDist - ballDist) / 1.35, 0, 1.05);
    const angleScore = THREE.MathUtils.clamp((fwdDot - 0.15) * 0.65, -0.35, 0.55);
    const exposureScore = exposedDot * 0.42;
    const closingScore = THREE.MathUtils.clamp(closingSpeed * 0.22, -0.25, 0.35);
    const heightPenalty = ball.y > 0.85 ? (ball.y - 0.85) * 1.15 : 0;
    const rearPenalty = Math.max(0, behindCarrierDot) * this.skillProfile.rearFoulCautionWeight * 0.65;
    const crowdPenalty = nearbyTeammates > 1 ? 0.32 : 0;
    const carrierVulnerableBonus =
      carrier.swimState === 'treading' || ball.carrierChargingShot ? 0.16 : 0;

    const score =
      distScore +
      angleScore +
      exposureScore +
      closingScore +
      carrierVulnerableBonus -
      heightPenalty -
      rearPenalty -
      crowdPenalty;

    const shouldSteal = score >= this.skillProfile.stealScoreThreshold;
    return {
      shouldSteal,
      score,
      reason: shouldSteal ? 'steal_window_open' : 'insufficient_steal_advantage',
      targetCarrierId: carrier.id,
    };
  }
}

