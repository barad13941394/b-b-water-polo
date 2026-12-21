import * as THREE from 'three';
import { ARENA_CONFIG } from '../config/ArenaConfig';
import type { TeamId } from '../ai/TeamTypes';

export interface GoalDetectionEvent {
  /** Team that conceded (whose goal the ball entered). */
  concedingTeam: TeamId;
  /** Team awarded the point (+1). */
  scoringTeam: TeamId;
  /** Which goal end was entered (-1 = West/Home goal, +1 = East/Away goal). */
  goalSide: -1 | 1;
  /** Interpolated world position where the ball crossed the goal plane. */
  crossX: number;
  crossY: number;
  crossZ: number;
}

/**
 * Continuous 3D swept goal-plane crossing detector matching World Aquatics goal geometry.
 *
 * Guarantees:
 *   - Uses previous-to-current frame segment intersection (zero tunneling on fast 15+ m/s shots)
 *   - Requires ball center to pass INSIDE the inner goal opening (excludes posts, crossbar, outside/above)
 *   - Requires full ball crossing past the goal line plane from the playing field side
 *   - Locks after a confirmed goal until resetForRestart() so duplicate scoring is impossible
 *   - East goal (+12.5m) = HOME BLUE scores; West goal (-12.5m) = AWAY RED scores
 */
export class GoalDetector {
  private locked = false;

  public resetForRestart(): void {
    this.locked = false;
  }

  public isLocked(): boolean {
    return this.locked;
  }

  /**
   * Evaluates whether a ball moving from prevPos -> currPos legally crossed completely into either goal.
   * Returns a GoalDetectionEvent on valid scoring crossing, or null otherwise.
   */
  public checkCrossing(
    prevPos: THREE.Vector3,
    currPos: THREE.Vector3,
    allowScoring: boolean,
  ): GoalDetectionEvent | null {
    if (this.locked || !allowScoring) return null;

    const { lineX, innerWidth, innerHeight } = ARENA_CONFIG.goal;
    const r = ARENA_CONFIG.ball.radius;
    const halfInnerW = innerWidth * 0.5;
    // Slight margin inside posts/crossbar so balls glancing frame aluminum never false-score
    const validHalfW = halfInnerW - r * 0.25;
    const validMaxY = innerHeight - r * 0.2;
    const validMinY = -0.05;
    // Full crossing threshold: ball completely beyond the front face of the goal line
    const fullCrossOffset = r * 0.85;

    // Check East goal (+X, defended by Away, scored by Home)
    const eastResult = this.testGoalSide(
      1,
      lineX,
      fullCrossOffset,
      validHalfW,
      validMinY,
      validMaxY,
      prevPos,
      currPos,
    );
    if (eastResult) {
      this.locked = true;
      return eastResult;
    }

    // Check West goal (-X, defended by Home, scored by Away)
    const westResult = this.testGoalSide(
      -1,
      lineX,
      fullCrossOffset,
      validHalfW,
      validMinY,
      validMaxY,
      prevPos,
      currPos,
    );
    if (westResult) {
      this.locked = true;
      return westResult;
    }

    return null;
  }

  private testGoalSide(
    side: -1 | 1,
    lineX: number,
    fullCrossOffset: number,
    validHalfW: number,
    validMinY: number,
    validMaxY: number,
    prevPos: THREE.Vector3,
    currPos: THREE.Vector3,
  ): GoalDetectionEvent | null {
    const frontPlaneX = side * lineX;
    const fullPlaneX = side * (lineX + fullCrossOffset);
    const dx = currPos.x - prevPos.x;

    // Must travel outward into the goal mouth from the field of play
    if (side === 1) {
      if (dx <= 0.0001) return null;
      if (prevPos.x > fullPlaneX || currPos.x < fullPlaneX) return null;
    } else {
      if (dx >= -0.0001) return null;
      if (prevPos.x < fullPlaneX || currPos.x > fullPlaneX) return null;
    }

    // Verify ball originated from the field side (or inside the front crossing margin)
    // and never jumps in sideways behind the goal line.
    if (side === 1 && prevPos.x > frontPlaneX && Math.abs(prevPos.z) > validHalfW) return null;
    if (side === -1 && prevPos.x < frontPlaneX && Math.abs(prevPos.z) > validHalfW) return null;

    // Verify exact crossing point on the FRONT goal line plane (prevents entering sideways behind posts)
    const tFront = THREE.MathUtils.clamp((frontPlaneX - prevPos.x) / dx, 0, 1);
    const entryY = prevPos.y + (currPos.y - prevPos.y) * tFront;
    const entryZ = prevPos.z + (currPos.z - prevPos.z) * tFront;

    if (Math.abs(entryZ) > validHalfW) return null;
    if (entryY < validMinY || entryY > validMaxY) return null;

    // Also verify the full-crossing point stays strictly inside the goal cavity
    const tFull = THREE.MathUtils.clamp((fullPlaneX - prevPos.x) / dx, 0, 1);
    const fullY = prevPos.y + (currPos.y - prevPos.y) * tFull;
    const fullZ = prevPos.z + (currPos.z - prevPos.z) * tFull;

    if (Math.abs(fullZ) > validHalfW + 0.06) return null;
    if (fullY < validMinY - 0.04 || fullY > validMaxY + 0.08) return null;

    const scoringTeam: TeamId = side === 1 ? 'home' : 'away';
    const concedingTeam: TeamId = side === 1 ? 'away' : 'home';

    return {
      goalSide: side,
      scoringTeam,
      concedingTeam,
      crossX: fullPlaneX,
      crossY: fullY,
      crossZ: fullZ,
    };
  }
}
