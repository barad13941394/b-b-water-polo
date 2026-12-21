import * as THREE from 'three';
import { ARENA_CONFIG } from '../config/ArenaConfig';

export type PlayerPosition =
  | 'goalkeeper'
  | 'center_defender'
  | 'left_wing'
  | 'right_wing'
  | 'driver_left'
  | 'driver_right'
  | 'center_forward';

export type FormationId = '3-3';
export type TacticalPhase = 'neutral' | 'attack' | 'defense';

export interface RoleAnchorSpec {
  /** Distance forward from own goal line (positive = toward opponent goal). */
  distFromOwnGoal?: number;
  /** Distance back from opponent goal line (positive = away from opponent goal). */
  distFromOppGoal?: number;
  /** Lateral offset from pool center (positive = player's team left side, negative = right side). */
  lateralLeft: number;
}

export interface FormationDefinition {
  id: FormationId;
  label: string;
  phases: Record<TacticalPhase, Record<PlayerPosition, RoleAnchorSpec>>;
}

export const REQUIRED_TEAM_POSITIONS: readonly PlayerPosition[] = [
  'goalkeeper',
  'center_defender',
  'left_wing',
  'right_wing',
  'driver_left',
  'driver_right',
  'center_forward',
] as const;

export const POSITION_SHORT_LABELS: Record<PlayerPosition, string> = {
  goalkeeper: 'GK',
  center_defender: 'CD',
  left_wing: 'LW',
  right_wing: 'RW',
  driver_left: 'DL',
  driver_right: 'DR',
  center_forward: 'CF',
};

/**
 * Official 3-3 Water Polo Tactical Formation calibrated for the 25m x 20m World Aquatics field:
 * - Balanced mid-pool spread when ball is loose (neutral)
 * - Classic 3-3 perimeter umbrella + 2m Center Forward pit when attacking
 * - Compact 3-3 goal-side defensive shell with Center Defender protecting the 2m pit
 */
export const FORMATION_3_3: FormationDefinition = {
  id: '3-3',
  label: '3-3 Classic',
  phases: {
    neutral: {
      goalkeeper: { distFromOwnGoal: 1.15, lateralLeft: 0.0 },
      center_defender: { distFromOwnGoal: 5.8, lateralLeft: 0.0 },
      left_wing: { distFromOwnGoal: 8.6, lateralLeft: 6.1 },
      right_wing: { distFromOwnGoal: 8.6, lateralLeft: -6.1 },
      driver_left: { distFromOwnGoal: 9.8, lateralLeft: 3.3 },
      driver_right: { distFromOwnGoal: 9.8, lateralLeft: -3.3 },
      center_forward: { distFromOwnGoal: 11.1, lateralLeft: 0.0 },
    },
    attack: {
      goalkeeper: { distFromOwnGoal: 1.35, lateralLeft: 0.0 },
      // High point / top outlet of the 3-3 attack umbrella
      center_defender: { distFromOppGoal: 10.6, lateralLeft: 0.0 },
      // Two wide 4-5m corner wings
      left_wing: { distFromOppGoal: 4.1, lateralLeft: 6.8 },
      right_wing: { distFromOppGoal: 4.1, lateralLeft: -6.8 },
      // Two perimeter drivers forming passing triangles on the 6-7m arc
      driver_left: { distFromOppGoal: 7.4, lateralLeft: 3.8 },
      driver_right: { distFromOppGoal: 7.4, lateralLeft: -3.8 },
      // Deep 2m hole-set Center Forward anchored in front of opponent cage
      center_forward: { distFromOppGoal: 2.65, lateralLeft: 0.0 },
    },
    defense: {
      goalkeeper: { distFromOwnGoal: 1.08, lateralLeft: 0.0 },
      // Center Defender seals the dangerous 2.5m pit
      center_defender: { distFromOwnGoal: 2.75, lateralLeft: 0.0 },
      // Wide defenders cover opponent wings
      left_wing: { distFromOwnGoal: 4.9, lateralLeft: 5.6 },
      right_wing: { distFromOwnGoal: 4.9, lateralLeft: -5.6 },
      // Perimeter drivers track outside shooters & passing lanes
      driver_left: { distFromOwnGoal: 7.5, lateralLeft: 3.1 },
      driver_right: { distFromOwnGoal: 7.5, lateralLeft: -3.1 },
      // Release forward positioned for counterattack near half-distance
      center_forward: { distFromOwnGoal: 11.4, lateralLeft: 0.0 },
    },
  },
};

export const FORMATIONS: Record<FormationId, FormationDefinition> = {
  '3-3': FORMATION_3_3,
};

export const DEFAULT_FORMATION_ID: FormationId = '3-3';

export interface WorldTarget2D {
  x: number;
  z: number;
}

/**
 * Converts a role anchor in formation space into world (x, z) coordinates for Home or Away.
 * Home defends West (-12.5m) -> attacks East (+12.5m), with team Left = -Z, Right = +Z.
 * Away defends East (+12.5m) -> attacks West (-12.5m), with team Left = +Z, Right = -Z.
 */
export function computeFormationAnchor(
  formation: FormationDefinition,
  phase: TacticalPhase,
  position: PlayerPosition,
  team: 'home' | 'away',
  out: WorldTarget2D,
): WorldTarget2D {
  const spec = formation.phases[phase][position];
  const ownGoalX = team === 'home' ? -ARENA_CONFIG.goal.lineX : ARENA_CONFIG.goal.lineX;
  const oppGoalX = team === 'home' ? ARENA_CONFIG.goal.lineX : -ARENA_CONFIG.goal.lineX;
  const attackDir = team === 'home' ? 1 : -1;
  const leftZSign = team === 'home' ? -1 : 1;

  if (spec.distFromOppGoal !== undefined) {
    out.x = oppGoalX - attackDir * spec.distFromOppGoal;
  } else {
    out.x = ownGoalX + attackDir * (spec.distFromOwnGoal ?? 6.0);
  }
  out.z = spec.lateralLeft * leftZSign;

  const maxX = ARENA_CONFIG.pool.fieldLength * 0.5 - 1.7;
  const maxZ = ARENA_CONFIG.pool.width * 0.5 - 1.55;
  out.x = THREE.MathUtils.clamp(out.x, -maxX, maxX);
  out.z = THREE.MathUtils.clamp(out.z, -maxZ, maxZ);
  return out;
}

/**
 * Official water polo kickoff lineup slots along each team's 2-meter / goal-line zone.
 * Home lines up along West goal line (-11.05m) facing East (+X); Away along East (+11.05m) facing West (-X).
 */
export function computeKickoffLineupAnchor(
  position: PlayerPosition,
  team: 'home' | 'away',
  out: WorldTarget2D,
): WorldTarget2D {
  const ownGoalX = team === 'home' ? -ARENA_CONFIG.goal.lineX : ARENA_CONFIG.goal.lineX;
  const attackDir = team === 'home' ? 1 : -1;
  const leftZSign = team === 'home' ? -1 : 1;

  if (position === 'goalkeeper') {
    out.x = ownGoalX + attackDir * 1.1;
    out.z = 0;
    return out;
  }

  const lateralMap: Record<Exclude<PlayerPosition, 'goalkeeper'>, number> = {
    left_wing: 6.4,
    driver_left: 3.9,
    center_forward: 1.55,
    center_defender: -1.45,
    driver_right: -3.9,
    right_wing: -6.4,
  };

  out.x = ownGoalX + attackDir * 1.45;
  out.z = lateralMap[position] * leftZSign;
  return out;
}
