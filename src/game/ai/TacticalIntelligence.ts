import * as THREE from 'three';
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

export interface AdaptiveSnapshot {
  /** Dominant opponent attacking channel from their own perspective or world Z bias. */
  dominantAttackZSign: number; // -1 (-Z), 0 (balanced), +1 (+Z)
  sideConcentration: number; // 0..1
  centerEntryThreat: number; // 0..1
  hotPassPairKey: string | null;
  hotPassTargetId: string | null;
  hotPassWeight: number; // 0..1
  hotShotZ: number;
  hotShotBias: number; // 0..1
  highCornerBias: number; // 0..1
}

export interface StrategyModifiers {
  attackStrategy: AttackStrategy;
  defenseStrategy: DefenseStrategy;
  wingSpreadScale: number;
  driverInwardOffset: number;
  attackDepthShift: number;
  shotThresholdDelta: number;
  passThresholdDelta: number;
  presserDistance: number;
  presserScoreBonus: number;
  defenderManWeight: number;
  defenderCompactness: number;
  laneShadeWeight: number;
}

const DEFAULT_ADAPTIVE_SNAPSHOT: AdaptiveSnapshot = {
  dominantAttackZSign: 0,
  sideConcentration: 0,
  centerEntryThreat: 0,
  hotPassPairKey: null,
  hotPassTargetId: null,
  hotPassWeight: 0,
  hotShotZ: 0,
  hotShotBias: 0,
  highCornerBias: 0.5,
};

/**
 * Tracks observable opponent attacking, passing, and shooting patterns strictly
 * from simulation state (never reading hidden/future player inputs).
 * Exponentially decays memory so gradual tactical adaptations occur smoothly.
 */
export class AdaptiveOpponentTracker {
  private readonly defendingTeam: TeamId;

  // World-Z attacking side counts (-Z north, center, +Z south)
  private negZAttackSamples = 0;
  private centerAttackSamples = 0;
  private posZAttackSamples = 0;
  private centerEntrySamples = 0;

  // Shot placement memory (exponential moving average)
  private shotNegZ = 0;
  private shotPosZ = 0;
  private shotHigh = 0;
  private shotLow = 0;

  // Repeated opponent pass pair memory ("fromId->toId")
  private readonly passPairCounts = new Map<string, number>();
  private readonly passPairTargets = new Map<string, string>();
  private sampleTimer = 0;
  private decayTimer = 0;

  private readonly snapshot: AdaptiveSnapshot = { ...DEFAULT_ADAPTIVE_SNAPSHOT };

  constructor(defendingTeam: TeamId) {
    this.defendingTeam = defendingTeam;
  }

  public reset(): void {
    this.negZAttackSamples = 0;
    this.centerAttackSamples = 0;
    this.posZAttackSamples = 0;
    this.centerEntrySamples = 0;
    this.shotNegZ = 0;
    this.shotPosZ = 0;
    this.shotHigh = 0;
    this.shotLow = 0;
    this.passPairCounts.clear();
    this.passPairTargets.clear();
    this.sampleTimer = 0;
    this.decayTimer = 0;
    Object.assign(this.snapshot, DEFAULT_ADAPTIVE_SNAPSHOT);
  }

  public observeCarrierFrame(dt: number, ball: BallContext, carrier: PlayerAgentView | null): void {
    this.decayTimer += dt;
    if (this.decayTimer >= 1.0) {
      const steps = Math.floor(this.decayTimer);
      this.decayTimer -= steps;
      const decay = Math.pow(0.94, steps);
      this.negZAttackSamples *= decay;
      this.centerAttackSamples *= decay;
      this.posZAttackSamples *= decay;
      this.centerEntrySamples *= decay;
      this.shotNegZ *= decay;
      this.shotPosZ *= decay;
      this.shotHigh *= decay;
      this.shotLow *= decay;
      for (const [k, v] of this.passPairCounts) {
        const next = v * decay;
        if (next < 0.05) {
          this.passPairCounts.delete(k);
          this.passPairTargets.delete(k);
        } else {
          this.passPairCounts.set(k, next);
        }
      }
    }

    if (!carrier || carrier.team === this.defendingTeam) return;

    this.sampleTimer += dt;
    if (this.sampleTimer < 0.25) return;
    this.sampleTimer = 0;

    // Only weight attacks occurring in the defending half or attacking approach
    const ownGoalX = getOwnGoalX(this.defendingTeam);
    const distFromOurGoal = Math.abs(carrier.x - ownGoalX);
    const weight = distFromOurGoal < 12.5 ? 1.0 : 0.4;

    if (carrier.z < -2.4) {
      this.negZAttackSamples += weight;
    } else if (carrier.z > 2.4) {
      this.posZAttackSamples += weight;
    } else {
      this.centerAttackSamples += weight;
    }

    if (distFromOurGoal < 7.5 && Math.abs(carrier.z) < 2.8) {
      this.centerEntrySamples += weight * 1.15;
    }
    this.refreshSnapshot();
  }

  public observePass(passerId: string, receiverId: string | null): void {
    if (!receiverId) return;
    const key = `${passerId}->${receiverId}`;
    this.passPairCounts.set(key, (this.passPairCounts.get(key) ?? 0) + 1.0);
    this.passPairTargets.set(key, receiverId);
    this.refreshSnapshot();
  }

  public observeShot(originX: number, originZ: number, targetY: number, targetZ: number): void {
    if (originZ < -1.8 || targetZ < -0.25) {
      this.shotNegZ += 1.0;
    } else if (originZ > 1.8 || targetZ > 0.25) {
      this.shotPosZ += 1.0;
    }
    if (targetY >= 0.56) {
      this.shotHigh += 1.0;
    } else {
      this.shotLow += 1.0;
    }
    const ownGoalX = getOwnGoalX(this.defendingTeam);
    if (Math.abs(originX - ownGoalX) < 7.5 && Math.abs(originZ) < 2.8) {
      this.centerEntrySamples += 1.1;
    }
    this.refreshSnapshot();
  }

  private refreshSnapshot(): void {
    const totalSide = this.negZAttackSamples + this.centerAttackSamples + this.posZAttackSamples;
    if (totalSide > 3.0) {
      const sideDiff = this.posZAttackSamples - this.negZAttackSamples;
      const dominance = Math.abs(sideDiff) / Math.max(1, totalSide);
      this.snapshot.dominantAttackZSign = dominance > 0.22 ? Math.sign(sideDiff) : 0;
      this.snapshot.sideConcentration = THREE.MathUtils.clamp(dominance * 1.65, 0, 1);
      this.snapshot.centerEntryThreat = THREE.MathUtils.clamp(
        this.centerEntrySamples / Math.max(4.5, totalSide * 0.72),
        0,
        1,
      );
    } else {
      this.snapshot.dominantAttackZSign = 0;
      this.snapshot.sideConcentration = 0;
      this.snapshot.centerEntryThreat = THREE.MathUtils.clamp(this.centerEntrySamples / 6.0, 0, 1);
    }

    let bestKey: string | null = null;
    let bestTarget: string | null = null;
    let bestVal = 0;
    for (const [k, v] of this.passPairCounts) {
      if (v > bestVal) {
        bestVal = v;
        bestKey = k;
        bestTarget = this.passPairTargets.get(k) ?? null;
      }
    }
    this.snapshot.hotPassPairKey = bestVal >= 1.6 ? bestKey : null;
    this.snapshot.hotPassTargetId = bestVal >= 1.6 ? bestTarget : null;
    this.snapshot.hotPassWeight = bestVal >= 1.6 ? THREE.MathUtils.clamp((bestVal - 1.2) / 2.5, 0, 1) : 0;

    const totalShots = this.shotNegZ + this.shotPosZ;
    if (totalShots >= 1.5) {
      const zBias = (this.shotPosZ - this.shotNegZ) / totalShots;
      this.snapshot.hotShotZ = THREE.MathUtils.clamp(zBias * 1.25, -1.0, 1.0);
      this.snapshot.hotShotBias = THREE.MathUtils.clamp(Math.abs(zBias) * Math.min(1, totalShots / 4), 0, 1);
    } else {
      this.snapshot.hotShotZ = 0;
      this.snapshot.hotShotBias = 0;
    }

    const totalY = this.shotHigh + this.shotLow;
    this.snapshot.highCornerBias = totalY >= 1.5 ? this.shotHigh / totalY : 0.5;
  }

  public getSnapshot(): Readonly<AdaptiveSnapshot> {
    return this.snapshot;
  }
}

const MIN_STRATEGY_HOLD_SECONDS = 4.8;
const FAST_BREAK_DURATION_SECONDS = 5.5;

/**
 * Hysteresis-gated Tactical AI Director selecting Attack & Defense strategies based on
 * match situation (score margin, period, remaining time), possession turnover windows,
 * and observable adaptive opponent patterns.
 */
export class TeamTacticsDirector {
  private readonly team: TeamId;
  private attackStrategy: AttackStrategy = 'balanced_attack';
  private defenseStrategy: DefenseStrategy = 'balanced_defense';
  private attackHoldTimer = 0;
  private defenseHoldTimer = 0;
  private fastBreakTimer = 0;
  private lastPossession: 'none' | TeamId = 'none';

  private readonly modifiers: StrategyModifiers = {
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
    defenderCompactness: 0.14,
    laneShadeWeight: 0.35,
  };

  constructor(team: TeamId) {
    this.team = team;
  }

  public reset(): void {
    this.attackStrategy = 'balanced_attack';
    this.defenseStrategy = 'balanced_defense';
    this.attackHoldTimer = 0;
    this.defenseHoldTimer = 0;
    this.fastBreakTimer = 0;
    this.lastPossession = 'none';
  }

  public getAttackStrategy(): AttackStrategy {
    return this.attackStrategy;
  }

  public getDefenseStrategy(): DefenseStrategy {
    return this.defenseStrategy;
  }

  /**
   * Forces an attack or defense strategy explicitly (useful for reproducible scenario verification)
   * or updates dynamically from match & adaptive context.
   */
  public forceStrategies(atk: AttackStrategy, def: DefenseStrategy): void {
    this.attackStrategy = atk;
    this.defenseStrategy = def;
    this.attackHoldTimer = MIN_STRATEGY_HOLD_SECONDS;
    this.defenseHoldTimer = MIN_STRATEGY_HOLD_SECONDS;
    this.rebuildModifiers();
  }

  public update(
    dt: number,
    ball: BallContext,
    match: MatchSituationContext,
    adaptive: Readonly<AdaptiveSnapshot>,
    opponents: readonly PlayerAgentView[],
  ): Readonly<StrategyModifiers> {
    this.attackHoldTimer = Math.max(0, this.attackHoldTimer - dt);
    this.defenseHoldTimer = Math.max(0, this.defenseHoldTimer - dt);
    this.fastBreakTimer = Math.max(0, this.fastBreakTimer - dt);

    // Detect counterattack transition when winning possession cleanly
    if (ball.possession === this.team && this.lastPossession !== this.team) {
      this.fastBreakTimer = FAST_BREAK_DURATION_SECONDS;
    } else if (ball.possession !== this.team && ball.possession !== 'none') {
      this.fastBreakTimer = 0;
    }
    this.lastPossession = ball.possession;

    const myScore = this.team === 'home' ? match.scoreHome : match.scoreAway;
    const oppScore = this.team === 'home' ? match.scoreAway : match.scoreHome;
    const scoreDiff = myScore - oppScore;
    const lateGame = (match.period >= 4 && match.clockSeconds <= 150) || match.clockSeconds <= 95;
    const leadingSafe = scoreDiff > 0 && lateGame;
    const trailingLate = scoreDiff < 0 && (lateGame || match.period >= 3);

    // -------------------------------------------------------------------------
    // Attack Strategy Selection (with minimum hold hysteresis)
    // -------------------------------------------------------------------------
    if (this.attackHoldTimer <= 0) {
      let desiredAtk: AttackStrategy = 'balanced_attack';

      // Measure how tightly opponents pack the central lane vs outer wings
      const oppGoalX = getOpponentGoalX(this.team);
      const leftZ = getLeftZSign(this.team);
      let centralDefenders = 0;
      let wingDefenders = 0;
      for (let i = 0; i < opponents.length; i++) {
        const opp = opponents[i];
        if (opp.isGoalkeeper) continue;
        const dGoal = Math.abs(oppGoalX - opp.x);
        if (dGoal < 8.5) {
          if (Math.abs(opp.z) < 2.6) centralDefenders += 1;
          else if (Math.abs(opp.z * leftZ) > 4.2) wingDefenders += 1;
        }
      }

      if (leadingSafe) {
        desiredAtk = 'possession_attack';
      } else if (this.fastBreakTimer > 1.2 && ball.possession === this.team && Math.abs(ball.x - oppGoalX) > 6.5) {
        desiredAtk = 'fast_attack';
      } else if (trailingLate && centralDefenders <= 2) {
        desiredAtk = 'central_attack';
      } else if (centralDefenders >= 2) {
        desiredAtk = 'wide_attack';
      } else if (wingDefenders >= 3) {
        desiredAtk = 'central_attack';
      } else if (scoreDiff >= 2) {
        desiredAtk = 'possession_attack';
      }

      if (desiredAtk !== this.attackStrategy) {
        this.attackStrategy = desiredAtk;
        this.attackHoldTimer = MIN_STRATEGY_HOLD_SECONDS;
      }
    }

    // -------------------------------------------------------------------------
    // Defense Strategy Selection (with minimum hold hysteresis & adaptive triggers)
    // -------------------------------------------------------------------------
    if (this.defenseHoldTimer <= 0) {
      let desiredDef: DefenseStrategy = 'balanced_defense';

      if (trailingLate) {
        desiredDef = 'high_pressure';
      } else if (leadingSafe) {
        desiredDef = 'zone_defense';
      } else if (adaptive.centerEntryThreat >= 0.45) {
        desiredDef = 'compact_defense';
      } else if (adaptive.hotPassWeight >= 0.55) {
        desiredDef = 'man_to_man_defense';
      } else if (adaptive.sideConcentration >= 0.45) {
        desiredDef = 'zone_defense';
      } else if (scoreDiff < 0 && Math.abs(ball.x - getOpponentGoalX(this.team)) > 4.0) {
        desiredDef = 'balanced_defense';
      }

      // Penalty/foul awareness: avoid overly reckless pressing immediately after conceding a foul
      if (match.foulCallActive && match.foulTeam === this.team && desiredDef === 'high_pressure') {
        desiredDef = 'compact_defense';
      }

      if (desiredDef !== this.defenseStrategy) {
        this.defenseStrategy = desiredDef;
        this.defenseHoldTimer = MIN_STRATEGY_HOLD_SECONDS;
      }
    }

    this.rebuildModifiers();
    return this.modifiers;
  }

  private rebuildModifiers(): void {
    const m = this.modifiers;
    m.attackStrategy = this.attackStrategy;
    m.defenseStrategy = this.defenseStrategy;

    switch (this.attackStrategy) {
      case 'wide_attack':
        m.wingSpreadScale = 1.16;
        m.driverInwardOffset = -0.65;
        m.attackDepthShift = 0.25;
        m.shotThresholdDelta = 0.05;
        m.passThresholdDelta = -0.12;
        break;
      case 'central_attack':
        m.wingSpreadScale = 0.88;
        m.driverInwardOffset = 1.05;
        m.attackDepthShift = -0.55;
        m.shotThresholdDelta = -0.10;
        m.passThresholdDelta = -0.05;
        break;
      case 'fast_attack':
        m.wingSpreadScale = 1.06;
        m.driverInwardOffset = 0.25;
        m.attackDepthShift = -1.35;
        m.shotThresholdDelta = -0.16;
        m.passThresholdDelta = -0.18;
        break;
      case 'possession_attack':
        m.wingSpreadScale = 1.04;
        m.driverInwardOffset = 0.0;
        m.attackDepthShift = 1.15;
        m.shotThresholdDelta = 0.42;
        m.passThresholdDelta = 0.14;
        break;
      default:
        m.wingSpreadScale = 1.0;
        m.driverInwardOffset = 0.0;
        m.attackDepthShift = 0.0;
        m.shotThresholdDelta = 0.0;
        m.passThresholdDelta = 0.0;
        break;
    }

    switch (this.defenseStrategy) {
      case 'high_pressure':
        m.presserDistance = 1.22;
        m.presserScoreBonus = 0.85;
        m.defenderManWeight = 0.72;
        m.defenderCompactness = 0.08;
        m.laneShadeWeight = 0.55;
        break;
      case 'compact_defense':
        m.presserDistance = 1.55;
        m.presserScoreBonus = 0.0;
        m.defenderManWeight = 0.36;
        m.defenderCompactness = 0.44;
        m.laneShadeWeight = 0.48;
        break;
      case 'zone_defense':
        m.presserDistance = 1.58;
        m.presserScoreBonus = -0.25;
        m.defenderManWeight = 0.28;
        m.defenderCompactness = 0.28;
        m.laneShadeWeight = 0.62;
        break;
      case 'man_to_man_defense':
        m.presserDistance = 1.28;
        m.presserScoreBonus = 0.45;
        m.defenderManWeight = 0.82;
        m.defenderCompactness = 0.10;
        m.laneShadeWeight = 0.42;
        break;
      default:
        m.presserDistance = 1.40;
        m.presserScoreBonus = 0.0;
        m.defenderManWeight = 0.58;
        m.defenderCompactness = 0.16;
        m.laneShadeWeight = 0.38;
        break;
    }
  }
}
