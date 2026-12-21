export type MatchState =
  | 'PRE_MATCH'
  | 'COACHES_ENTERING'
  | 'TEAMS_ENTERING'
  | 'POSITIONING'
  | 'WAITING_FOR_WHISTLE'
  | 'KICKOFF'
  | 'BALL_CONTEST'
  | 'POSSESSION_ESTABLISHED'
  | 'MATCH_IN_PROGRESS'
  | 'GOAL_SCORED'
  | 'GOAL_CELEBRATION'
  | 'MATCH_PAUSED'
  | 'MATCH_ENDED';

export const TEAM_DISPLAY_NAMES = {
  home: 'HOME BLUE',
  away: 'AWAY RED',
} as const;

export const MATCH_STATE_LABELS: Record<MatchState, string> = {
  PRE_MATCH: 'PRE-MATCH',
  COACHES_ENTERING: 'COACHES ENTERING',
  TEAMS_ENTERING: 'TEAMS ENTERING',
  POSITIONING: 'LINING UP',
  WAITING_FOR_WHISTLE: 'SET FOR WHISTLE',
  KICKOFF: 'KICKOFF!',
  BALL_CONTEST: 'SPRINT TO BALL',
  POSSESSION_ESTABLISHED: 'POSSESSION SET',
  MATCH_IN_PROGRESS: 'IN PLAY',
  GOAL_SCORED: 'GOAL!',
  GOAL_CELEBRATION: 'GOAL CELEBRATION',
  MATCH_PAUSED: 'PAUSED',
  MATCH_ENDED: 'FULL TIME',
};

export interface MatchFlowSnapshot {
  state: MatchState;
  stateElapsed: number;
  countdown: number | null; // 3, 2, 1, or 0 ("GO!") during WAITING_FOR_WHISTLE / KICKOFF
  refereeWhistleActive: boolean;
  isIntroCameraActive: boolean;
  areControlsUnlocked: boolean;
  isPickupAllowed: boolean;
  coachesProgress: number; // 0..1 walk progress along deck
  refereeProgress: number; // 0..1 walk progress along deck
  refereeSignal: 'idle' | 'raise' | 'blow' | 'drop' | 'goal' | 'foul';
  scoreHome: number;
  scoreAway: number;
  period: number;
  clockSeconds: number;
  lastScoringTeam: 'home' | 'away' | null;
  lastScorerLabel: string | null;
  goalBannerActive: boolean;
  restartPossessionTeam: 'home' | 'away' | null;
  isPostGoalRestart: boolean;
  foulCallActive: boolean;
  foulReason: string | null;
  foulTeam: 'home' | 'away' | null;
}

const QUARTER_DURATION_SECONDS = 480; // 8:00 official quarter length
const COACHES_ENTER_DURATION = 3.8;
const TEAMS_ENTER_DURATION = 4.2;
const RESTART_ENTER_DURATION = 3.0;
const POSITIONING_MIN_DURATION = 1.6;
const POSITIONING_MAX_DURATION = 4.6;
const WAITING_DURATION = 3.0; // 3..2..1 countdown
const RESTART_WAITING_DURATION = 2.0; // Snappier post-goal restart countdown
const KICKOFF_DURATION = 0.75;
const BALL_CONTEST_TIMEOUT = 14.0;
const POSSESSION_HOLD_DURATION = 1.5;
const GOAL_SCORED_DURATION = 1.15;
const GOAL_CELEBRATION_DURATION = 3.0;

/**
 * Deterministic state machine governing the official B&B WATERPOLO match flow:
 * - Opening ceremony (coaches, teams, lineup, whistle, kickoff)
 * - Live quarter clock ticking strictly during live play
 * - Duplicate-proof goal scoring, celebration, referee signal, and post-goal restart
 */
export class MatchFlow {
  private state: MatchState = 'PRE_MATCH';
  private pausedFromState: MatchState = 'PRE_MATCH';
  private stateElapsed = 0;
  private whistlePlayedThisKickoff = false;
  private coachesProgress = 0;
  private refereeProgress = 0;

  private scoreHome = 0;
  private scoreAway = 0;
  private period = 1;
  private quarterDurationSeconds = QUARTER_DURATION_SECONDS;
  private clockSeconds = QUARTER_DURATION_SECONDS;
  private lastScoringTeam: 'home' | 'away' | null = null;
  private lastScorerLabel: string | null = null;
  private restartPossessionTeam: 'home' | 'away' | null = null;
  private isPostGoalRestart = false;
  private foulSignalTimer = 0;
  private foulReason: string | null = null;
  private foulTeam: 'home' | 'away' | null = null;

  private onStateChanged?: (next: MatchState, prev: MatchState) => void;
  private onWhistle?: () => void;
  private onGoalScored?: (
    scoringTeam: 'home' | 'away',
    scorerLabel: string,
    scoreHome: number,
    scoreAway: number,
  ) => void;

  constructor(callbacks?: {
    onStateChanged?: (next: MatchState, prev: MatchState) => void;
    onWhistle?: () => void;
    onGoalScored?: (
      scoringTeam: 'home' | 'away',
      scorerLabel: string,
      scoreHome: number,
      scoreAway: number,
    ) => void;
  }) {
    this.onStateChanged = callbacks?.onStateChanged;
    this.onWhistle = callbacks?.onWhistle;
    this.onGoalScored = callbacks?.onGoalScored;
  }

  public getState(): MatchState {
    return this.state;
  }

  public getScore(): { home: number; away: number } {
    return { home: this.scoreHome, away: this.scoreAway };
  }

  public isLivePlay(): boolean {
    return (
      this.state === 'KICKOFF' ||
      this.state === 'BALL_CONTEST' ||
      this.state === 'POSSESSION_ESTABLISHED' ||
      this.state === 'MATCH_IN_PROGRESS'
    );
  }

  public isCelebratingGoal(): boolean {
    return this.state === 'GOAL_SCORED' || this.state === 'GOAL_CELEBRATION';
  }

  public isSequenceRunning(): boolean {
    return (
      this.state === 'COACHES_ENTERING' ||
      this.state === 'TEAMS_ENTERING' ||
      this.state === 'POSITIONING' ||
      this.state === 'WAITING_FOR_WHISTLE' ||
      this.state === 'KICKOFF'
    );
  }

  public isPaused(): boolean {
    return this.state === 'MATCH_PAUSED';
  }

  public setQuarterDuration(seconds: number): void {
    const clamped = Math.max(60, Math.min(600, Math.round(seconds)));
    const prevDur = this.quarterDurationSeconds;
    this.quarterDurationSeconds = clamped;
    if (this.state === 'PRE_MATCH') {
      this.clockSeconds = clamped;
    } else if (prevDur !== clamped) {
      this.clockSeconds = Math.min(this.clockSeconds, clamped);
    }
  }

  public getQuarterDuration(): number {
    return this.quarterDurationSeconds;
  }

  /**
   * Starts a fresh official match opening sequence, resetting score and clock to 0-0 Q1.
   * Ignored if an opening sequence is already active (prevents duplicate kickoffs).
   */
  public startOpeningSequence(): boolean {
    if (this.isSequenceRunning()) return false;
    this.coachesProgress = 0;
    this.refereeProgress = 0;
    this.whistlePlayedThisKickoff = false;
    this.scoreHome = 0;
    this.scoreAway = 0;
    this.period = 1;
    this.clockSeconds = this.quarterDurationSeconds;
    this.lastScoringTeam = null;
    this.lastScorerLabel = null;
    this.restartPossessionTeam = null;
    this.isPostGoalRestart = false;
    this.foulSignalTimer = 0;
    this.foulReason = null;
    this.foulTeam = null;
    this.transitionTo('COACHES_ENTERING');
    return true;
  }

  /**
   * Records a validated 3D goal event. Strictly rejects duplicate or non-live-play goals.
   * Conceding team automatically receives restart possession per water polo rules.
   */
  public triggerGoal(scoringTeam: 'home' | 'away', scorerLabel: string): boolean {
    if (!this.isLivePlay()) return false;

    if (scoringTeam === 'home') {
      this.scoreHome += 1;
    } else {
      this.scoreAway += 1;
    }

    this.lastScoringTeam = scoringTeam;
    this.lastScorerLabel = scorerLabel;
    this.restartPossessionTeam = scoringTeam === 'home' ? 'away' : 'home';
    this.whistlePlayedThisKickoff = false;

    this.transitionTo('GOAL_SCORED');
    this.onWhistle?.();
    this.onGoalScored?.(scoringTeam, scorerLabel, this.scoreHome, this.scoreAway);
    return true;
  }

  /**
   * Consumes the pending post-goal restart possession team once the kickoff attaches the ball.
   */
  public consumeRestartPossessionTeam(): 'home' | 'away' | null {
    const team = this.restartPossessionTeam;
    this.restartPossessionTeam = null;
    return team;
  }

  /**
   * Returns match flow cleanly to PRE_MATCH (e.g., returning to Main Menu).
   */
  public resetToPreMatch(): void {
    this.coachesProgress = 0;
    this.refereeProgress = 0;
    this.whistlePlayedThisKickoff = false;
    this.scoreHome = 0;
    this.scoreAway = 0;
    this.period = 1;
    this.clockSeconds = this.quarterDurationSeconds;
    this.lastScoringTeam = null;
    this.lastScorerLabel = null;
    this.restartPossessionTeam = null;
    this.isPostGoalRestart = false;
    this.foulSignalTimer = 0;
    this.foulReason = null;
    this.foulTeam = null;
    this.transitionTo('PRE_MATCH');
  }

  /**
   * Signals a defensive foul detected from actual illegal body interference.
   * Blows the referee whistle and animates the official's foul call WITHOUT
   * removing, excluding, or locking out any player from the match.
   */
  public triggerDefensiveFoul(offendingTeam: 'home' | 'away', reason: string): boolean {
    if (!this.isLivePlay() || this.foulSignalTimer > 0.35) return false;
    this.foulTeam = offendingTeam;
    this.foulReason = reason;
    this.foulSignalTimer = 1.65;
    this.onWhistle?.();
    return true;
  }

  public togglePause(): MatchState {
    if (this.state === 'PRE_MATCH' || this.state === 'MATCH_ENDED') return this.state;
    if (this.state === 'MATCH_PAUSED') {
      this.transitionTo(this.pausedFromState);
    } else {
      this.pausedFromState = this.state;
      this.transitionTo('MATCH_PAUSED');
    }
    return this.state;
  }

  public setPaused(paused: boolean): void {
    if (this.state === 'PRE_MATCH' || this.state === 'MATCH_ENDED') return;
    if (paused && this.state !== 'MATCH_PAUSED') {
      this.pausedFromState = this.state;
      this.transitionTo('MATCH_PAUSED');
    } else if (!paused && this.state === 'MATCH_PAUSED') {
      this.transitionTo(this.pausedFromState);
    }
  }

  private transitionTo(next: MatchState): void {
    if (this.state === next) return;
    const prev = this.state;
    this.state = next;
    this.stateElapsed = 0;
    this.onStateChanged?.(next, prev);
  }

  public update(
    deltaSeconds: number,
    allPlayersAtGoalLines: boolean,
    hasPossession: boolean,
  ): MatchFlowSnapshot {
    const dt = Math.min(Math.max(0, deltaSeconds), 0.05);

    if (this.state !== 'MATCH_PAUSED') {
      this.stateElapsed += dt;
      if (this.foulSignalTimer > 0) {
        this.foulSignalTimer = Math.max(0, this.foulSignalTimer - dt);
        if (this.foulSignalTimer <= 0) {
          this.foulReason = null;
          this.foulTeam = null;
        }
      }
    }

    // Advance official quarter countdown strictly during live play
    if (this.isLivePlay()) {
      this.clockSeconds = Math.max(0, this.clockSeconds - dt);
      if (this.clockSeconds <= 0) {
        if (this.period < 4) {
          this.period += 1;
          this.clockSeconds = this.quarterDurationSeconds;
          this.onWhistle?.();
        } else {
          this.clockSeconds = 0;
          this.onWhistle?.();
          this.transitionTo('MATCH_ENDED');
        }
      }
    }

    const waitDur = this.isPostGoalRestart ? RESTART_WAITING_DURATION : WAITING_DURATION;
    const enterDur = this.isPostGoalRestart ? RESTART_ENTER_DURATION : TEAMS_ENTER_DURATION;

    switch (this.state) {
      case 'COACHES_ENTERING': {
        this.coachesProgress = Math.min(1, this.stateElapsed / COACHES_ENTER_DURATION);
        this.refereeProgress = Math.min(1, this.stateElapsed / (COACHES_ENTER_DURATION * 0.92));
        if (this.stateElapsed >= COACHES_ENTER_DURATION) {
          this.coachesProgress = 1;
          this.refereeProgress = 1;
          this.transitionTo('TEAMS_ENTERING');
        }
        break;
      }
      case 'TEAMS_ENTERING': {
        this.coachesProgress = 1;
        this.refereeProgress = 1;
        if (this.stateElapsed >= enterDur) {
          this.transitionTo('POSITIONING');
        }
        break;
      }
      case 'POSITIONING': {
        if (
          (allPlayersAtGoalLines && this.stateElapsed >= POSITIONING_MIN_DURATION) ||
          this.stateElapsed >= POSITIONING_MAX_DURATION
        ) {
          this.transitionTo('WAITING_FOR_WHISTLE');
        }
        break;
      }
      case 'WAITING_FOR_WHISTLE': {
        if (this.stateElapsed >= waitDur) {
          this.transitionTo('KICKOFF');
          if (!this.whistlePlayedThisKickoff) {
            this.whistlePlayedThisKickoff = true;
            this.onWhistle?.();
          }
        }
        break;
      }
      case 'KICKOFF': {
        if (hasPossession) {
          this.isPostGoalRestart = false;
          this.transitionTo('POSSESSION_ESTABLISHED');
        } else if (this.stateElapsed >= KICKOFF_DURATION) {
          this.isPostGoalRestart = false;
          this.transitionTo('BALL_CONTEST');
        }
        break;
      }
      case 'BALL_CONTEST': {
        if (hasPossession) {
          this.transitionTo('POSSESSION_ESTABLISHED');
        } else if (this.stateElapsed >= BALL_CONTEST_TIMEOUT) {
          this.transitionTo('MATCH_IN_PROGRESS');
        }
        break;
      }
      case 'POSSESSION_ESTABLISHED': {
        if (this.stateElapsed >= POSSESSION_HOLD_DURATION) {
          this.transitionTo('MATCH_IN_PROGRESS');
        }
        break;
      }
      case 'GOAL_SCORED': {
        if (this.stateElapsed >= GOAL_SCORED_DURATION) {
          this.transitionTo('GOAL_CELEBRATION');
        }
        break;
      }
      case 'GOAL_CELEBRATION': {
        if (this.stateElapsed >= GOAL_CELEBRATION_DURATION) {
          this.isPostGoalRestart = true;
          this.whistlePlayedThisKickoff = false;
          this.transitionTo('TEAMS_ENTERING');
        }
        break;
      }
      default:
        break;
    }

    const countdown =
      this.state === 'WAITING_FOR_WHISTLE'
        ? Math.max(1, Math.ceil(waitDur - this.stateElapsed))
        : this.state === 'KICKOFF'
          ? 0
          : null;

    const refereeSignal: MatchFlowSnapshot['refereeSignal'] =
      this.state === 'GOAL_SCORED' || this.state === 'GOAL_CELEBRATION'
        ? 'goal'
        : this.foulSignalTimer > 0
          ? 'foul'
          : this.state === 'POSITIONING'
            ? 'raise'
            : this.state === 'WAITING_FOR_WHISTLE'
              ? this.stateElapsed > waitDur - 0.85
                ? 'blow'
                : 'raise'
              : this.state === 'KICKOFF'
                ? 'drop'
                : 'idle';

    const isIntroCameraActive =
      this.state === 'COACHES_ENTERING' ||
      this.state === 'TEAMS_ENTERING' ||
      this.state === 'POSITIONING' ||
      this.state === 'WAITING_FOR_WHISTLE' ||
      this.state === 'KICKOFF';

    const areControlsUnlocked = this.isLivePlay();

    return {
      state: this.state,
      stateElapsed: this.stateElapsed,
      countdown,
      refereeWhistleActive: this.state === 'KICKOFF' || this.state === 'GOAL_SCORED' || this.foulSignalTimer > 0.9,
      isIntroCameraActive,
      areControlsUnlocked,
      isPickupAllowed: areControlsUnlocked,
      coachesProgress: this.coachesProgress,
      refereeProgress: this.refereeProgress,
      refereeSignal,
      scoreHome: this.scoreHome,
      scoreAway: this.scoreAway,
      period: this.period,
      clockSeconds: this.clockSeconds,
      lastScoringTeam: this.lastScoringTeam,
      lastScorerLabel: this.lastScorerLabel,
      goalBannerActive: this.state === 'GOAL_SCORED' || this.state === 'GOAL_CELEBRATION',
      restartPossessionTeam: this.restartPossessionTeam,
      isPostGoalRestart: this.isPostGoalRestart,
      foulCallActive: this.foulSignalTimer > 0,
      foulReason: this.foulReason,
      foulTeam: this.foulTeam,
    };
  }
}
