export type AISkillLevel = 'beginner' | 'intermediate' | 'advanced' | 'professional';

export interface AISkillProfile {
  readonly level: AISkillLevel;
  readonly label: string;
  /** Minimum time defender observes carrier vulnerability before committing to a steal (seconds). */
  readonly reactionDelaySeconds: number;
  /** Minimum cooldown between consecutive steal attempts by the same defender (seconds). */
  readonly stealAttemptCooldown: number;
  /** Minimum team-wide cooldown before another teammate tries a steal (seconds). */
  readonly teamStealCooldown: number;
  /** Maximum physical distance from ball holder to consider launching a jump steal (meters). */
  readonly maxChallengeDistance: number;
  /** Composite steal score threshold required to commit (higher = more selective/conservative). */
  readonly stealScoreThreshold: number;
  /** Minimum forward alignment dot toward ball before triggering (prevents sloppy fouls on higher tiers). */
  readonly minApproachAngleDot: number;
  /** Dynamic lunge impulse multiplier within water polo swim limits. */
  readonly approachSpeedScale: number;
  /** Natural IK hand aim dispersion in meters (physical precision only, never auto-steals). */
  readonly handAimJitterMeters: number;
  /** Multiplier on how decisively the AI pivots toward a newly dislodged loose ball. */
  readonly recoveryQuickness: number;
  /** Readiness threshold against rear tackles (higher skill avoids reckless back-interference fouls). */
  readonly rearFoulCautionWeight: number;
}

export const AI_SKILL_PROFILES: Record<AISkillLevel, AISkillProfile> = {
  beginner: {
    level: 'beginner',
    label: 'Beginner',
    reactionDelaySeconds: 0.42,
    stealAttemptCooldown: 3.8,
    teamStealCooldown: 2.6,
    maxChallengeDistance: 2.15,
    stealScoreThreshold: 0.82,
    minApproachAngleDot: 0.18,
    approachSpeedScale: 0.86,
    handAimJitterMeters: 0.24,
    recoveryQuickness: 0.72,
    rearFoulCautionWeight: 0.35,
  },
  intermediate: {
    level: 'intermediate',
    label: 'Intermediate',
    reactionDelaySeconds: 0.26,
    stealAttemptCooldown: 2.65,
    teamStealCooldown: 1.75,
    maxChallengeDistance: 2.38,
    stealScoreThreshold: 0.58,
    minApproachAngleDot: 0.32,
    approachSpeedScale: 0.94,
    handAimJitterMeters: 0.15,
    recoveryQuickness: 0.86,
    rearFoulCautionWeight: 0.65,
  },
  advanced: {
    level: 'advanced',
    label: 'Advanced',
    reactionDelaySeconds: 0.15,
    stealAttemptCooldown: 1.85,
    teamStealCooldown: 1.15,
    maxChallengeDistance: 2.55,
    stealScoreThreshold: 0.40,
    minApproachAngleDot: 0.46,
    approachSpeedScale: 1.0,
    handAimJitterMeters: 0.08,
    recoveryQuickness: 0.95,
    rearFoulCautionWeight: 0.88,
  },
  professional: {
    level: 'professional',
    label: 'Pro',
    reactionDelaySeconds: 0.08,
    stealAttemptCooldown: 1.35,
    teamStealCooldown: 0.85,
    maxChallengeDistance: 2.68,
    stealScoreThreshold: 0.26,
    minApproachAngleDot: 0.58,
    approachSpeedScale: 1.06,
    handAimJitterMeters: 0.025,
    recoveryQuickness: 1.0,
    rearFoulCautionWeight: 1.0,
  },
};

export const DEFAULT_AI_SKILL: AISkillLevel = 'intermediate';

export function getAISkillProfile(level: AISkillLevel): AISkillProfile {
  return AI_SKILL_PROFILES[level] ?? AI_SKILL_PROFILES[DEFAULT_AI_SKILL];
}
