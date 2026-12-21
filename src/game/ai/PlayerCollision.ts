import type { PlayerAgentView } from './TeamTypes';

const MIN_PLAYER_SEPARATION = 1.12;
const MIN_PLAYER_SEPARATION_SQ = MIN_PLAYER_SEPARATION * MIN_PLAYER_SEPARATION;

/**
 * Smooth pairwise player-to-player collision solver preventing overlapping bodies
 * across all teammates, opponents, goalkeepers, and the human athlete.
 * Zero per-frame heap allocations.
 */
export function resolvePlayerCollisions(agents: readonly PlayerAgentView[], passes = 2): void {
  const count = agents.length;
  for (let p = 0; p < passes; p++) {
    for (let i = 0; i < count; i++) {
      const a = agents[i];
      for (let j = i + 1; j < count; j++) {
        const b = agents[j];
        let dx = b.x - a.x;
        let dz = b.z - a.z;
        const distSq = dx * dx + dz * dz;

        if (distSq >= MIN_PLAYER_SEPARATION_SQ) continue;

        let dist = Math.sqrt(distSq);
        if (dist < 0.0001) {
          // Deterministic tie-breaker so coincident spawns never produce NaN
          dx = i % 2 === 0 ? 1 : -1;
          dz = j % 2 === 0 ? 0.35 : -0.35;
          dist = Math.hypot(dx, dz);
        }

        const nx = dx / dist;
        const nz = dz / dist;
        const overlap = MIN_PLAYER_SEPARATION - dist;

        // Keep goalkeepers anchored more strongly near their goal crease
        let weightA = 0.5;
        let weightB = 0.5;
        if (a.isGoalkeeper && !b.isGoalkeeper) {
          weightA = 0.15;
          weightB = 0.85;
        } else if (b.isGoalkeeper && !a.isGoalkeeper) {
          weightA = 0.85;
          weightB = 0.15;
        } else if (a.isHuman && !b.isHuman) {
          weightA = 0.38;
          weightB = 0.62;
        } else if (b.isHuman && !a.isHuman) {
          weightA = 0.62;
          weightB = 0.38;
        }

        a.applyOffset(-nx * overlap * weightA, -nz * overlap * weightA);
        b.applyOffset(nx * overlap * weightB, nz * overlap * weightB);
      }
    }
  }
}
