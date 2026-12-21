import * as THREE from 'three';
import { ARENA_CONFIG } from '../config/ArenaConfig';
import type { SwimState } from '../player/SwimmingPhysics';
import {
  REQUIRED_TEAM_POSITIONS,
  type PlayerPosition,
} from './Formations';

export type TeamId = 'home' | 'away';
export type TeamPossession = 'none' | TeamId;

export type AIState =
  | 'Idle'
  | 'Swimming'
  | 'Positioning'
  | 'Attacking'
  | 'Defending'
  | 'ReceivingBall'
  | 'PassingBall'
  | 'Shooting'
  | 'Goalkeeping';

/**
 * Structured tactical decision states driving role-aware AI behavior.
 */
export type TacticalAIState =
  | 'HOLD_POSITION'
  | 'RETURN_TO_POSITION'
  | 'INTERCEPT_BALL'
  | 'APPROACH_BALL'
  | 'COLLECT_BALL'
  | 'HOLDING_BALL'
  | 'EVALUATE_SHOT'
  | 'EVALUATE_PASS'
  | 'PREPARE_SHOT'
  | 'SHOOT'
  | 'PREPARE_PASS'
  | 'PASS'
  | 'SUPPORT_ATTACK'
  | 'DEFEND'
  | 'MARK_OPPONENT'
  | 'GOALKEEPER_DEFEND';

/**
 * Lightweight zero-GC view of any athlete in the pool (human or AI),
 * shared across TeamCoordinator, AIPlayerController, passing evaluation,
 * and pairwise player collision resolution.
 */
export interface PlayerAgentView {
  id: string;
  team: TeamId;
  position: PlayerPosition;
  capNumber: number;
  isHuman: boolean;
  isGoalkeeper: boolean;
  x: number;
  z: number;
  yaw: number;
  vx: number;
  vz: number;
  swimState: SwimState;
  aiState: AIState;
  tacticalState: TacticalAIState;
  hasBall: boolean;
  applyOffset: (dx: number, dz: number) => void;
}

export type AttackStrategy =
  | 'balanced_attack'
  | 'wide_attack'
  | 'central_attack'
  | 'fast_attack'
  | 'possession_attack';

export type DefenseStrategy =
  | 'balanced_defense'
  | 'high_pressure'
  | 'compact_defense'
  | 'zone_defense'
  | 'man_to_man_defense';

export interface MatchSituationContext {
  period: number;
  clockSeconds: number;
  scoreHome: number;
  scoreAway: number;
  isLivePlay: boolean;
  isStoppage: boolean;
  isRestart: boolean;
  foulCallActive: boolean;
  foulTeam: TeamId | null;
  elapsedSeconds: number;
}

export interface BallContext {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  inWater: boolean;
  speed: number;
  possession: TeamPossession;
  carrierId: string | null;
  lastThrowerId: string | null;
  lastThrowTime: number;
  intendedReceiverId: string | null;
  lastPassTime: number;
  elapsedSeconds: number;
  /** Visible in-world cue when ball holder has coiled back into charged shot wind-up. */
  carrierChargingShot?: boolean;
}

export interface TeamRosterEntry {
  id: string;
  team: TeamId;
  position: PlayerPosition;
  capNumber: number;
  isGoalkeeper: boolean;
  homeX: number;
  homeZ: number;
  initialYaw: number;
}

/**
 * Exact 7-player Home Team lineup calibrated to the 25m x 20m World Aquatics field:
 *   #1 Goalkeeper       (AI)
 *   #2 Center Defender  (AI)
 *   #3 Left Wing        (AI)  — Home Left = -Z (North)
 *   #4 Right Wing       (AI)  — Home Right = +Z (South)
 *   #5 Driver Left      (AI)
 *   #6 Center Forward   (AI)
 *   #7 Driver Right     (Human athlete, defined separately as HUMAN_ROSTER_ENTRY)
 *
 * Defends West goal (-12.5m), attacks East goal (+12.5m).
 */
export const HUMAN_ROSTER_ENTRY: TeamRosterEntry = {
  id: 'home_human_7',
  team: 'home',
  position: 'driver_right',
  capNumber: 7,
  isGoalkeeper: false,
  homeX: -2.4,
  homeZ: 0.0,
  initialYaw: Math.PI / 2,
};

export const HOME_AI_ROSTER: readonly TeamRosterEntry[] = [
  {
    id: 'home_gk_1',
    team: 'home',
    position: 'goalkeeper',
    capNumber: 1,
    isGoalkeeper: true,
    homeX: -11.35,
    homeZ: 0.0,
    initialYaw: Math.PI / 2,
  },
  {
    id: 'home_cd_2',
    team: 'home',
    position: 'center_defender',
    capNumber: 2,
    isGoalkeeper: false,
    homeX: -6.4,
    homeZ: 0.0,
    initialYaw: Math.PI / 2,
  },
  {
    id: 'home_lw_3',
    team: 'home',
    position: 'left_wing',
    capNumber: 3,
    isGoalkeeper: false,
    homeX: -3.7,
    homeZ: -5.9,
    initialYaw: Math.PI / 2,
  },
  {
    id: 'home_rw_4',
    team: 'home',
    position: 'right_wing',
    capNumber: 4,
    isGoalkeeper: false,
    homeX: -3.7,
    homeZ: 5.9,
    initialYaw: Math.PI / 2,
  },
  {
    id: 'home_dl_5',
    team: 'home',
    position: 'driver_left',
    capNumber: 5,
    isGoalkeeper: false,
    homeX: -2.35,
    homeZ: -3.3,
    initialYaw: Math.PI / 2,
  },
  {
    id: 'home_cf_6',
    team: 'home',
    position: 'center_forward',
    capNumber: 6,
    isGoalkeeper: false,
    homeX: -1.65,
    homeZ: 2.6,
    initialYaw: Math.PI / 2,
  },
];

/**
 * Exact 7-player Away Team lineup calibrated to the 25m x 20m World Aquatics field:
 *   #1 Goalkeeper       (AI)
 *   #2 Center Defender  (AI)
 *   #3 Left Wing        (AI)  — Away Left = +Z (South)
 *   #4 Right Wing       (AI)  — Away Right = -Z (North)
 *   #5 Driver Left      (AI)
 *   #6 Center Forward   (AI)
 *   #7 Driver Right     (AI)
 *
 * Defends East goal (+12.5m), attacks West goal (-12.5m).
 */
export const AWAY_AI_ROSTER: readonly TeamRosterEntry[] = [
  {
    id: 'away_gk_1',
    team: 'away',
    position: 'goalkeeper',
    capNumber: 1,
    isGoalkeeper: true,
    homeX: 11.35,
    homeZ: 0.0,
    initialYaw: -Math.PI / 2,
  },
  {
    id: 'away_cd_2',
    team: 'away',
    position: 'center_defender',
    capNumber: 2,
    isGoalkeeper: false,
    homeX: 6.4,
    homeZ: 0.0,
    initialYaw: -Math.PI / 2,
  },
  {
    id: 'away_lw_3',
    team: 'away',
    position: 'left_wing',
    capNumber: 3,
    isGoalkeeper: false,
    homeX: 3.7,
    homeZ: 5.9,
    initialYaw: -Math.PI / 2,
  },
  {
    id: 'away_rw_4',
    team: 'away',
    position: 'right_wing',
    capNumber: 4,
    isGoalkeeper: false,
    homeX: 3.7,
    homeZ: -5.9,
    initialYaw: -Math.PI / 2,
  },
  {
    id: 'away_dl_5',
    team: 'away',
    position: 'driver_left',
    capNumber: 5,
    isGoalkeeper: false,
    homeX: 2.35,
    homeZ: 3.3,
    initialYaw: -Math.PI / 2,
  },
  {
    id: 'away_cf_6',
    team: 'away',
    position: 'center_forward',
    capNumber: 6,
    isGoalkeeper: false,
    homeX: 1.65,
    homeZ: -2.6,
    initialYaw: -Math.PI / 2,
  },
  {
    id: 'away_dr_7',
    team: 'away',
    position: 'driver_right',
    capNumber: 7,
    isGoalkeeper: false,
    homeX: 3.1,
    homeZ: -0.4,
    initialYaw: -Math.PI / 2,
  },
];

/**
 * Verifies the exact 7v7 roster invariant (14 active players total, every position filled once per team).
 */
export function validateTeamRosters(): boolean {
  const homeAll = [...HOME_AI_ROSTER, HUMAN_ROSTER_ENTRY];
  const awayAll = [...AWAY_AI_ROSTER];
  if (homeAll.length !== 7 || awayAll.length !== 7) {
    throw new Error(`Invalid team sizes: home=${homeAll.length}, away=${awayAll.length} (expected 7 each).`);
  }
  for (const [label, roster] of [['home', homeAll], ['away', awayAll]] as const) {
    const posSet = new Set(roster.map((p) => p.position));
    if (posSet.size !== REQUIRED_TEAM_POSITIONS.length) {
      throw new Error(`Team ${label} does not contain all 7 unique positions.`);
    }
    for (const req of REQUIRED_TEAM_POSITIONS) {
      if (!posSet.has(req)) {
        throw new Error(`Team ${label} missing required position: ${req}`);
      }
    }
  }
  return true;
}

export function getAttackDirectionX(team: TeamId): 1 | -1 {
  return team === 'home' ? 1 : -1;
}

export function getLeftZSign(team: TeamId): 1 | -1 {
  return team === 'home' ? -1 : 1;
}

export function getOwnGoalX(team: TeamId): number {
  const lineX = ARENA_CONFIG.goal.lineX;
  return team === 'home' ? -lineX : lineX;
}

export function getOpponentGoalX(team: TeamId): number {
  const lineX = ARENA_CONFIG.goal.lineX;
  return team === 'home' ? lineX : -lineX;
}

export function getPoolClampX(): number {
  return ARENA_CONFIG.pool.fieldLength * 0.5 - 1.7;
}

export function getPoolClampZ(): number {
  return ARENA_CONFIG.pool.width * 0.5 - 1.55;
}
