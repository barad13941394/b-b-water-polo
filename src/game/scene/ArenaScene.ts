import * as THREE from 'three';
import { ARENA_CONFIG } from '../config/ArenaConfig';
import type { GameSettings, GraphicsQuality } from '../config/SettingsConfig';
import type { ResourceRegistry } from '../core/ResourceRegistry';
import { drawScoreboardTexture, generateProceduralTextures } from '../assets/ProceduralTextures';
import { createMaterialLibrary, type MaterialLibrary } from '../assets/MaterialLibrary';
import { PoolBasin } from '../environment/PoolBasin';
import { WaterSurface } from '../environment/WaterSurface';
import { createWaterPoloGoal } from '../environment/WaterPoloGoal';
import { ArenaStadium } from '../environment/ArenaStadium';
import { LightingRig } from '../environment/LightingRig';
import { PlayerController, type TouchInputState } from '../player/PlayerController';
import { SharedPlayerAssets } from '../player/SharedPlayerAssets';
import type { BallPoseInput } from '../player/PlayerAnimation';
import type { SwimPhysicsSnapshot, SwimState } from '../player/SwimmingPhysics';
import { WaterPoloBall } from '../ball/WaterPoloBall';
import { BallPhysics } from '../ball/BallPhysics';
import { BallAttachment } from '../ball/BallAttachment';
import { BallInteraction } from '../ball/BallInteraction';
import { PickupAnimation } from '../ball/PickupAnimation';
import {
  computeShotLaunchParams,
  MAX_SHOT_CHARGE_SECONDS,
  ShootingAnimation,
} from '../ball/ShootingAnimation';
import { PassingAnimation } from '../ball/PassingAnimation';
import { STEAL_CONFIG, StealSystem, type StealFoulReason, type StealState } from '../ball/StealSystem';
import { AIPlayerController, type AIActionCallbacks, type AIKickoffOverride } from '../ai/AIPlayerController';
import { resolvePlayerCollisions } from '../ai/PlayerCollision';
import {
  computeKickoffLineupAnchor,
  DEFAULT_FORMATION_ID,
  POSITION_SHORT_LABELS,
  type WorldTarget2D,
} from '../ai/Formations';
import { TeamCoordinator } from '../ai/TeamCoordinator';
import {
  AWAY_AI_ROSTER,
  HOME_AI_ROSTER,
  HUMAN_ROSTER_ENTRY,
  validateTeamRosters,
  type BallContext,
  type MatchSituationContext,
  type PlayerAgentView,
  type TeamPossession,
} from '../ai/TeamTypes';
import { MatchFlow, TEAM_DISPLAY_NAMES, type MatchFlowSnapshot, type MatchState } from '../match/MatchFlow';
import { GoalDetector } from '../match/GoalDetector';
import { PoolsideOfficials } from '../environment/PoolsideOfficials';
import { SoundEngine } from '../core/SoundEngine';
import type { SwimInput } from '../player/SwimmingPhysics';

export type BallActionState = 'loose' | 'pickup' | 'holding' | 'charging' | 'shooting' | 'passing';

export interface BallHudStatus {
  mode: BallActionState;
  canPickup: boolean;
  canSteal: boolean;
  possession: TeamPossession;
  carrierLabel: string | null;
  activePlayerLabel: string;
  /** Live normalized shot charge 0.0 .. 1.0 while charging. */
  shotCharge: number;
  stealState: StealState;
  stealFeedback: string | null;
}

export interface MatchHudStatus {
  state: MatchState;
  countdown: number | null;
  possession: TeamPossession;
  attackingTeam: TeamPossession;
  carrierLabel: string | null;
  activePlayerLabel: string;
  isPaused: boolean;
  scoreHome: number;
  scoreAway: number;
  period: number;
  clockSeconds: number;
  lastScoringTeam: 'home' | 'away' | null;
  lastScorerLabel: string | null;
  goalBannerActive: boolean;
  foulCallActive: boolean;
  foulReason: string | null;
  foulTeam: 'home' | 'away' | null;
}

const HUMAN_AGENT_ID = 'home_human_7';

const _forwardDir = new THREE.Vector3();
const _releaseOrigin = new THREE.Vector3();
const _launchVel = new THREE.Vector3();
const _handWorldPos = new THREE.Vector3();
const _stealerHandWorldPos = new THREE.Vector3();
const _ballWorldPos = new THREE.Vector3();
const _kickoffAnchor: WorldTarget2D = { x: 0, z: 0 };
const _kickoffOverrideScratch: AIKickoffOverride = {
  mode: 'lineup',
  targetX: 0,
  targetZ: 0,
  faceX: 0,
  faceZ: 0,
};
const _humanAutopilotScratch: SwimInput = { forward: 0, turn: 0, tread: false };

export class ArenaScene {
  public readonly scene: THREE.Scene;
  private readonly materials: MaterialLibrary;
  private readonly lightingRig: LightingRig;
  private readonly poolBasin: PoolBasin;
  private readonly waterSurface: WaterSurface;
  private readonly westGoal: THREE.Group;
  private readonly eastGoal: THREE.Group;
  private readonly stadium: ArenaStadium;
  private readonly officials: PoolsideOfficials;
  private readonly soundEngine = new SoundEngine();
  private readonly matchFlow: MatchFlow;
  private readonly goalDetector = new GoalDetector();
  private readonly sharedPlayerAssets: SharedPlayerAssets;
  private readonly player: PlayerController;
  private readonly aiPlayers: AIPlayerController[] = [];
  private readonly aiMap = new Map<string, AIPlayerController>();
  private readonly homeCoordinator = new TeamCoordinator('home', DEFAULT_FORMATION_ID);
  private readonly awayCoordinator = new TeamCoordinator('away', DEFAULT_FORMATION_ID);
  private readonly allAgentViews: PlayerAgentView[] = [];
  private readonly humanAgentView: PlayerAgentView;

  private readonly ball: WaterPoloBall;
  private readonly ballPhysics: BallPhysics;
  private readonly ballAttachment: BallAttachment;
  private readonly ballInteraction: BallInteraction;
  private readonly pickupAnim = new PickupAnimation();
  private readonly shootingAnim = new ShootingAnimation();
  private readonly passingAnim = new PassingAnimation();
  private readonly stealSystem = new StealSystem();

  private readonly isSoftwareGl: boolean;
  private readonly getWaveHeightFn: (x: number, z: number) => number;
  private readonly aiCallbacks: AIActionCallbacks;
  private readonly scoreboardCtx: CanvasRenderingContext2D;
  private readonly scoreboardMap: THREE.CanvasTexture;
  private currentQuality: GraphicsQuality = 'high';
  private lastSbHome = -1;
  private lastSbAway = -1;
  private lastSbPeriod = -1;
  private lastSbClockSec = -1;
  private lastSbStatus = '';

  private isActivePlay = false;
  private latestMatchSnap: MatchFlowSnapshot = {
    state: 'PRE_MATCH',
    stateElapsed: 0,
    countdown: null,
    refereeWhistleActive: false,
    isIntroCameraActive: false,
    areControlsUnlocked: false,
    isPickupAllowed: false,
    coachesProgress: 0,
    refereeProgress: 0,
    refereeSignal: 'idle',
    scoreHome: 0,
    scoreAway: 0,
    period: 1,
    clockSeconds: 480,
    lastScoringTeam: null,
    lastScorerLabel: null,
    goalBannerActive: false,
    restartPossessionTeam: null,
    isPostGoalRestart: false,
    foulCallActive: false,
    foulReason: null,
    foulTeam: null,
  };

  // Single-owner ball possession & active-human switching tracking
  private activeHumanId: string = HUMAN_AGENT_ID;
  private lastSwitchedFromId: string | null = null;
  private lastSwitchSimTime = -10;
  private humanFallbackCarrierTimer = 0;
  private ballState: BallActionState = 'loose'; // Human-specific action animation state
  private shotCharge = 0; // Normalized 0.0 .. 1.0 charge level
  private pendingPickupAiId: string | null = null;
  private carrierKind: 'none' | 'human' | 'ai' = 'none';
  private carrierAiId: string | null = null;
  private carrierTeam: TeamPossession = 'none';
  private lastThrowerId: string | null = null;
  private lastThrowTime = -10;
  private intendedReceiverId: string | null = null;
  private lastPassTime = -10;
  private lastShotTeam: 'home' | 'away' | null = null;
  private lastShotLabel: string | null = null;
  private simElapsedSeconds = 0;

  private lastStealJumpLift = 0;
  private lastStealArmExt = 0;
  private lastStealProgress = 0;
  private lastStealFeedback: string | null = null;
  private aiAlertFeedback: string | null = null;
  private aiAlertFeedbackTimer = 0;
  private humanPickupLockoutTimer = 0;
  private humanDislodgedTimer = 0;
  private humanDislodgedDuration: number = STEAL_CONFIG.opponentRecoilSeconds;
  private lastReportedMode: BallActionState = 'loose';
  private lastReportedCanPickup = false;
  private lastReportedCanSteal = false;
  private lastReportedPossession: TeamPossession = 'none';
  private lastReportedCarrierLabel: string | null = null;
  private lastReportedBallActivePlayer = '';
  private lastReportedChargePercent = -1;
  private lastReportedStealState: StealState = 'NORMAL_SWIMMING';
  private lastReportedStealFeedback: string | null = null;
  private lastReportedMatchState: MatchState = 'PRE_MATCH';
  private lastReportedCountdown: number | null = null;
  private lastReportedMatchPossession: TeamPossession = 'none';
  private lastReportedMatchCarrierLabel: string | null = null;
  private lastReportedMatchActivePlayer = '';
  private lastReportedScoreHome = 0;
  private lastReportedScoreAway = 0;
  private lastReportedPeriod = 1;
  private lastReportedClockSec = 480;
  private lastReportedGoalBanner = false;
  private lastReportedFoulActive = false;
  private lastReportedFoulReason: string | null = null;
  private readonly onBallStatusChanged?: (status: BallHudStatus) => void;
  private readonly onMatchStatusChanged?: (status: MatchHudStatus) => void;

  private readonly ballPoseInput: BallPoseInput = { kind: 'none', progress: 0 };
  private readonly ballContext: BallContext = {
    x: 0,
    y: 0.05,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    inWater: true,
    speed: 0,
    possession: 'none',
    carrierId: null,
    lastThrowerId: null,
    lastThrowTime: -10,
    intendedReceiverId: null,
    lastPassTime: -10,
    elapsedSeconds: 0,
    carrierChargingShot: false,
  };
  private readonly matchSituation: MatchSituationContext = {
    period: 1,
    clockSeconds: 480,
    scoreHome: 0,
    scoreAway: 0,
    isLivePlay: false,
    isStoppage: true,
    isRestart: false,
    foulCallActive: false,
    foulTeam: null,
    elapsedSeconds: 0,
  };

  constructor(
    renderer: THREE.WebGLRenderer,
    registry: ResourceRegistry,
    isSoftwareGl: boolean,
    initialSettings: GameSettings,
    onPlayerStateChanged?: (state: SwimState) => void,
    onBallStatusChanged?: (status: BallHudStatus) => void,
    onMatchStatusChanged?: (status: MatchHudStatus) => void,
  ) {
    this.isSoftwareGl = isSoftwareGl;
    this.onBallStatusChanged = onBallStatusChanged;
    this.onMatchStatusChanged = onMatchStatusChanged;
    this.scene = new THREE.Scene();

    this.matchFlow = new MatchFlow({
      onStateChanged: (next, prev) => {
        if (next === 'COACHES_ENTERING') {
          this.soundEngine.setCrowdIntensity(0.42);
        } else if (next === 'TEAMS_ENTERING' && prev === 'GOAL_CELEBRATION') {
          // Smooth post-goal restart: reset ball to center while preserving score & clock
          this.preparePostGoalRestart();
          this.soundEngine.setCrowdIntensity(0.45);
        } else if (next === 'WAITING_FOR_WHISTLE') {
          this.soundEngine.setCrowdIntensity(0.68);
        } else if (next === 'KICKOFF') {
          this.soundEngine.setCrowdIntensity(0.92);
          this.soundEngine.playSplash(0.85);
          this.player.setAutopilotInput(null);
          // Official rule: team that conceded the last goal receives restart possession
          const restartTeam = this.matchFlow.consumeRestartPossessionTeam();
          if (restartTeam) {
            this.assignRestartPossession(restartTeam);
          }
        } else if (next === 'GOAL_SCORED') {
          this.soundEngine.setCrowdIntensity(1.0);
          this.soundEngine.playGoalCheer(2.6);
          this.cancelActiveBallActions();
        } else if (next === 'MATCH_IN_PROGRESS') {
          this.soundEngine.setCrowdIntensity(0.48);
        } else if (next === 'MATCH_ENDED') {
          this.soundEngine.setCrowdIntensity(0.88);
          this.soundEngine.playGoalCheer(2.2);
          this.cancelActiveBallActions();
          this.player.setAutopilotInput(null);
          this.player.setControlsEnabled(false);
          this.isActivePlay = false;
        } else if (next === 'PRE_MATCH') {
          this.soundEngine.setCrowdIntensity(0.2);
          this.player.setAutopilotInput(null);
        }
        this.soundEngine.setPaused(next === 'MATCH_PAUSED');
        this.reportMatchStatusIfChanged();
      },
      onWhistle: () => {
        this.soundEngine.playWhistle(0.88);
      },
    });

    const maxAnisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy() || 1);
    const textures = generateProceduralTextures(registry, maxAnisotropy);
    this.scoreboardCtx = textures.scoreboardCtx;
    this.scoreboardMap = textures.scoreboardMap;
    this.materials = createMaterialLibrary(registry, textures, isSoftwareGl);

    this.lightingRig = new LightingRig(
      this.scene,
      renderer,
      this.materials.ledFixtureEmissive,
      registry,
      isSoftwareGl,
    );
    this.scene.add(this.lightingRig.group);

    this.poolBasin = new PoolBasin(this.materials, registry);
    this.scene.add(this.poolBasin.group);

    this.waterSurface = new WaterSurface(registry, isSoftwareGl);
    this.scene.add(this.waterSurface.group);

    this.stadium = new ArenaStadium(this.materials, registry);
    this.scene.add(this.stadium.group);

    this.officials = new PoolsideOfficials(registry);
    this.scene.add(this.officials.group);

    const goalLineX = ARENA_CONFIG.goal.lineX;
    this.westGoal = createWaterPoloGoal('WestWaterPoloGoal', this.materials, registry);
    this.westGoal.position.set(-goalLineX, 0, 0);
    this.scene.add(this.westGoal);

    this.eastGoal = createWaterPoloGoal('EastWaterPoloGoal', this.materials, registry);
    this.eastGoal.position.set(goalLineX, 0, 0);
    this.eastGoal.rotation.y = Math.PI;
    this.scene.add(this.eastGoal);

    this.getWaveHeightFn = (x: number, z: number) => this.waterSurface.getWaveHeightAt(x, z);

    // Shared geometries, PBR skin/face/cap/briefs materials, and ripple textures across all 14 athletes
    this.sharedPlayerAssets = new SharedPlayerAssets(registry, maxAnisotropy);

    // Main human athlete (Home Team #7, deep navy & sky blue kit)
    this.player = new PlayerController(
      registry,
      maxAnisotropy,
      onPlayerStateChanged,
      {
        onPickupRequest: () => this.requestPickupBall(),
        onDropRequest: () => this.requestDropBall(),
        onStealRequest: () => this.requestStealBall(),
        onSwitchPlayerRequest: () => this.switchPlayer(),
      },
      this.sharedPlayerAssets,
    );
    this.scene.add(this.player.group);

    // Enforce exact 7v7 roster invariant (14 active athletes, all 7 official positions once per team)
    validateTeamRosters();

    this.humanAgentView = {
      id: HUMAN_ROSTER_ENTRY.id,
      team: HUMAN_ROSTER_ENTRY.team,
      position: HUMAN_ROSTER_ENTRY.position,
      capNumber: HUMAN_ROSTER_ENTRY.capNumber,
      isHuman: true,
      isGoalkeeper: HUMAN_ROSTER_ENTRY.isGoalkeeper,
      x: HUMAN_ROSTER_ENTRY.homeX,
      z: HUMAN_ROSTER_ENTRY.homeZ,
      yaw: HUMAN_ROSTER_ENTRY.initialYaw,
      vx: 0,
      vz: 0,
      swimState: 'treading',
      aiState: 'Idle',
      tacticalState: 'HOLD_POSITION',
      hasBall: false,
      applyOffset: (dx: number, dz: number) => this.player.applyOffset(dx, dz),
    };
    this.allAgentViews.push(this.humanAgentView);

    // Instantiate Home AI teammates (6 athletes: #1 GK, #2 CD, #3 LW, #4 RW, #5 DL, #6 CF)
    // and Away AI team (7 athletes: #1 GK, #2 CD, #3 LW, #4 RW, #5 DL, #6 CF, #7 DR)
    const combinedRoster = [...HOME_AI_ROSTER, ...AWAY_AI_ROSTER];
    for (let i = 0; i < combinedRoster.length; i++) {
      const entry = combinedRoster[i];
      const ai = new AIPlayerController(
        entry,
        registry,
        maxAnisotropy,
        this.sharedPlayerAssets,
        (i + 1) * 1.37,
      );
      this.aiPlayers.push(ai);
      this.aiMap.set(entry.id, ai);
      this.scene.add(ai.group);
      this.allAgentViews.push(ai.syncAgentView());
    }

    // Shared ball system
    this.ball = new WaterPoloBall(this.materials, registry);
    this.scene.add(this.ball.group);

    this.ballPhysics = new BallPhysics();
    this.ballPhysics.reset(0, 0, 0);
    this.ball.group.position.copy(this.ballPhysics.position);

    this.ballAttachment = new BallAttachment(
      this.player.getRightHandSocket(),
      this.scene,
      this.ball.group,
      this.ball.radius,
    );

    this.ballInteraction = new BallInteraction(registry);
    this.scene.add(this.ballInteraction.group);

    // Action bridge for AI pickup/attach/shot/pass & Phase 14 AI steal events
    this.aiCallbacks = {
      requestPickup: (agentId: string) => this.handleAiPickupRequest(agentId),
      onAttachBall: (agentId: string) => this.handleAiAttachBall(agentId),
      onReleaseShot: (agentId: string, tx: number, ty: number, tz: number, shotPower?: number) =>
        this.handleAiReleaseShot(agentId, tx, ty, tz, shotPower),
      onReleasePass: (agentId: string, tx: number, tz: number, targetAgentId: string | null) =>
        this.handleAiReleasePass(agentId, tx, tz, targetAgentId),
      onStealJump: (agentId: string) => {
        const ai = this.aiMap.get(agentId);
        if (ai) {
          const v = ai.syncAgentView();
          const waveY = this.getWaveHeightFn(v.x, v.z);
          this.ballInteraction.triggerSplash(v.x, v.z, waveY, 0.56);
        }
        this.soundEngine.playSplash(0.64);
      },
      onStealLand: () => {
        this.soundEngine.playSplash(0.38);
      },
      onStealFoul: (_stealerId: string, offendingTeam, reason: StealFoulReason) => {
        this.matchFlow.triggerDefensiveFoul(offendingTeam, reason);
        this.reportMatchStatusIfChanged();
      },
      onStealThreat: (_stealerId: string, targetCarrierId: string, stealerX: number, stealerZ: number) => {
        if (targetCarrierId === this.activeHumanId) {
          this.aiAlertFeedback = 'Defender Closing!';
          this.aiAlertFeedbackTimer = 0.45;
        } else {
          this.aiMap.get(targetCarrierId)?.notifyStealThreat(stealerX, stealerZ);
        }
      },
      onStealDislodged: (_stealerId: string, dislodgedCarrierId: string | null, knockVelocity: THREE.Vector3) => {
        if (!dislodgedCarrierId) return;
        const wasHuman = this.carrierKind === 'human' && dislodgedCarrierId === this.activeHumanId;
        const victimAi =
          this.carrierKind === 'ai' && this.carrierAiId === dislodgedCarrierId
            ? this.aiMap.get(dislodgedCarrierId)
            : undefined;

        if (!wasHuman && !victimAi && !(this.carrierKind === 'ai' && dislodgedCarrierId === HUMAN_AGENT_ID)) return;

        this.ballAttachment.detachToWorld(_releaseOrigin);
        if (wasHuman) {
          this.pickupAnim.cancel();
          this.shootingAnim.cancel();
          this.passingAnim.cancel();
          this.shotCharge = 0;
          this.ballState = 'loose';
          this.humanPickupLockoutTimer = STEAL_CONFIG.opponentPickupLockoutSeconds;
          this.humanDislodgedDuration = STEAL_CONFIG.opponentRecoilSeconds;
          this.humanDislodgedTimer = this.humanDislodgedDuration;
          this.aiAlertFeedback = 'Ball Dislodged!';
          this.aiAlertFeedbackTimer = 1.1;
        } else if (victimAi) {
          victimAi.triggerDislodgedReaction(
            STEAL_CONFIG.opponentRecoilSeconds,
            STEAL_CONFIG.opponentPickupLockoutSeconds,
          );
          this.aiAlertFeedback = 'Ball Knocked Loose!';
          this.aiAlertFeedbackTimer = 0.95;
        } else {
          this.humanPickupLockoutTimer = STEAL_CONFIG.opponentPickupLockoutSeconds;
          this.humanDislodgedDuration = STEAL_CONFIG.opponentRecoilSeconds;
          this.humanDislodgedTimer = this.humanDislodgedDuration;
        }

        this.carrierKind = 'none';
        this.carrierAiId = null;
        this.carrierTeam = 'none';
        this.lastThrowerId = null;
        this.intendedReceiverId = null;
        this.pendingPickupAiId = null;

        const waveY = this.getWaveHeightFn(_releaseOrigin.x, _releaseOrigin.z);
        this.ballPhysics.launch(
          _releaseOrigin,
          knockVelocity,
          2.4,
          0.8,
          -1.8,
          waveY,
        );
        this.ballInteraction.triggerSplash(_releaseOrigin.x, _releaseOrigin.z, waveY, 0.58);
        this.soundEngine.playSplash(0.66);

        this.homeCoordinator.invalidateDecisions(true);
        this.awayCoordinator.invalidateDecisions(true);
      },
    };

    this.applySettings(initialSettings, renderer);
  }

  private handleAiPickupRequest(agentId: string): boolean {
    if (!this.latestMatchSnap.isPickupAllowed) return false;
    if (this.carrierKind !== 'none') return false;
    if (this.ballState === 'pickup') return false;
    if (this.pendingPickupAiId !== null && this.pendingPickupAiId !== agentId) return false;
    this.pendingPickupAiId = agentId;
    return true;
  }

  private handleAiAttachBall(agentId: string): void {
    const ai = this.aiMap.get(agentId);
    if (!ai || !this.latestMatchSnap.isPickupAllowed || this.carrierKind !== 'none' || this.ballState === 'pickup') {
      if (this.pendingPickupAiId === agentId) this.pendingPickupAiId = null;
      return;
    }

    const view = ai.syncAgentView();
    const dist = Math.hypot(
      this.ballPhysics.position.x - view.x,
      this.ballPhysics.position.z - view.z,
    );
    if (dist > 3.0) {
      if (this.pendingPickupAiId === agentId) this.pendingPickupAiId = null;
      return;
    }

    this.pendingPickupAiId = null;
    this.intendedReceiverId = null;
    this.carrierKind = 'ai';
    this.carrierAiId = agentId;
    this.carrierTeam = ai.entry.team;
    ai.setHasBall(true);
    this.homeCoordinator.invalidateDecisions(true);
    this.awayCoordinator.invalidateDecisions(true);

    const waveY = this.getWaveHeightFn(this.ballPhysics.position.x, this.ballPhysics.position.z);
    this.ballInteraction.triggerSplash(
      this.ballPhysics.position.x,
      this.ballPhysics.position.z,
      waveY,
      0.38,
    );
    this.soundEngine.playSplash(0.45);
    this.ballAttachment.attachTo(ai.getRightHandSocket());
  }

  private handleAiReleaseShot(
    agentId: string,
    targetX: number,
    targetY: number,
    targetZ: number,
    shotPower = 0.72,
  ): void {
    const ai = this.aiMap.get(agentId);
    if (!ai || this.carrierKind !== 'ai' || this.carrierAiId !== agentId) return;

    this.ballAttachment.detachToWorld(_releaseOrigin);
    ai.setHasBall(false);
    this.carrierKind = 'none';
    this.carrierAiId = null;
    this.carrierTeam = 'none';
    this.lastThrowerId = agentId;
    this.lastThrowTime = this.simElapsedSeconds;
    this.intendedReceiverId = null;
    this.lastShotTeam = ai.entry.team;
    const defendingCoord = ai.entry.team === 'home' ? this.awayCoordinator : this.homeCoordinator;
    defendingCoord.observeOpponentShot(_releaseOrigin.x, _releaseOrigin.z, targetY, targetZ);
    this.homeCoordinator.invalidateDecisions(true);
    this.awayCoordinator.invalidateDecisions(true);
    const teamTag = ai.entry.team === 'home' ? 'Home' : 'Away';
    this.lastShotLabel = `${teamTag} #${ai.entry.capNumber} ${POSITION_SHORT_LABELS[ai.entry.position]}`;

    const dx = targetX - _releaseOrigin.x;
    const dz = targetZ - _releaseOrigin.z;
    const dist = Math.max(0.5, Math.hypot(dx, dz));
    const launchParams = computeShotLaunchParams(shotPower);
    const speed = launchParams.speed;
    const flightTime = THREE.MathUtils.clamp(dist / speed, 0.22, 1.45);
    const vy = THREE.MathUtils.clamp(
      (targetY - _releaseOrigin.y + 0.5 * 9.81 * flightTime * flightTime) / flightTime,
      0.8,
      5.8,
    );

    _launchVel.set((dx / dist) * speed, vy, (dz / dist) * speed);
    const waveY = this.getWaveHeightFn(_releaseOrigin.x, _releaseOrigin.z);
    this.ballPhysics.launch(
      _releaseOrigin,
      _launchVel,
      -(dz / dist) * launchParams.backspin,
      0.6,
      (dx / dist) * launchParams.backspin,
      waveY,
    );
  }

  private handleAiReleasePass(
    agentId: string,
    targetX: number,
    targetZ: number,
    targetAgentId: string | null,
  ): void {
    const ai = this.aiMap.get(agentId);
    if (!ai || this.carrierKind !== 'ai' || this.carrierAiId !== agentId) return;

    this.ballAttachment.detachToWorld(_releaseOrigin);
    ai.setHasBall(false);
    this.carrierKind = 'none';
    this.carrierAiId = null;
    this.carrierTeam = 'none';
    this.lastThrowerId = agentId;
    this.lastThrowTime = this.simElapsedSeconds;
    this.intendedReceiverId = targetAgentId;
    this.lastPassTime = this.simElapsedSeconds;
    const ownCoord = ai.entry.team === 'home' ? this.homeCoordinator : this.awayCoordinator;
    const oppCoord = ai.entry.team === 'home' ? this.awayCoordinator : this.homeCoordinator;
    ownCoord.recordPass(agentId, targetAgentId, this.simElapsedSeconds);
    oppCoord.observeOpponentPass(agentId, targetAgentId);
    this.homeCoordinator.invalidateDecisions(true);
    this.awayCoordinator.invalidateDecisions(true);

    const dx = targetX - _releaseOrigin.x;
    const dz = targetZ - _releaseOrigin.z;
    const dist = Math.max(0.5, Math.hypot(dx, dz));
    const speed = THREE.MathUtils.clamp(dist * 1.15, 5.2, 8.8);
    const flightTime = THREE.MathUtils.clamp(dist / speed, 0.35, 1.3);
    const vy = THREE.MathUtils.clamp(
      (0.35 - _releaseOrigin.y + 0.5 * 9.81 * flightTime * flightTime) / flightTime,
      2.2,
      5.8,
    );

    _launchVel.set((dx / dist) * speed, vy, (dz / dist) * speed);
    const waveY = this.getWaveHeightFn(_releaseOrigin.x, _releaseOrigin.z);
    this.ballPhysics.launch(
      _releaseOrigin,
      _launchVel,
      -(dz / dist) * PassingAnimation.LAUNCH_BACKSPIN,
      0.35,
      (dx / dist) * PassingAnimation.LAUNCH_BACKSPIN,
      waveY,
    );
  }

  public applySettings(settings: GameSettings, renderer: THREE.WebGLRenderer): void {
    this.currentQuality = settings.quality;
    this.matchFlow.setQuarterDuration(settings.quarterDurationSeconds);
    const presetValues = this.lightingRig.applyPreset(settings.lightingPreset, this.scene, renderer);
    this.lightingRig.setQuality(settings.quality, this.isSoftwareGl);
    this.waterSurface.setQuality(settings.quality, this.isSoftwareGl);
    this.waterSurface.setWaveIntensity(settings.waterWaveIntensity);
    this.waterSurface.applyLightingPreset(settings.lightingPreset, presetValues.fogHex, presetValues.fogDensity);
    this.stadium.setQuality(settings.quality);
    this.poolBasin.setFieldZonesVisible(settings.showFieldZones);
    this.soundEngine.applySettings(settings.audioEnabled, settings.masterVolume);
    this.homeCoordinator.setSkillLevel(settings.aiDifficulty);
    this.awayCoordinator.setSkillLevel(settings.aiDifficulty);
  }

  private cancelActiveBallActions(): void {
    this.pickupAnim.cancel();
    this.shootingAnim.cancel();
    this.passingAnim.cancel();
    this.stealSystem.reset();
    this.lastStealJumpLift = 0;
    this.lastStealArmExt = 0;
    this.lastStealProgress = 0;
    this.lastStealFeedback = null;
    this.aiAlertFeedback = null;
    this.aiAlertFeedbackTimer = 0;
    this.humanPickupLockoutTimer = 0;
    this.humanDislodgedTimer = 0;
    this.shotCharge = 0;
    this.ballState = 'loose';
    this.pendingPickupAiId = null;
    for (let i = 0; i < this.aiPlayers.length; i++) {
      this.aiPlayers[i].cancelBallActions();
    }
  }

  private preparePostGoalRestart(): void {
    if (this.ballAttachment.isAttached()) {
      this.ballAttachment.detachToWorld(_releaseOrigin);
    }
    this.cancelActiveBallActions();
    if (this.carrierAiId) {
      this.aiMap.get(this.carrierAiId)?.setHasBall(false);
    }
    this.carrierKind = 'none';
    this.carrierAiId = null;
    this.carrierTeam = 'none';
    this.lastShotTeam = null;
    this.lastShotLabel = null;
    this.intendedReceiverId = null;
    this.goalDetector.resetForRestart();
    this.homeCoordinator.resetPassHistory();
    this.awayCoordinator.resetPassHistory();
    this.homeCoordinator.invalidateDecisions(true);
    this.awayCoordinator.invalidateDecisions(true);
    this.ballPhysics.reset(0, 0, 0);
    this.ball.group.position.copy(this.ballPhysics.position);
    this.player.clearAllInputs();
    this.player.setControlsEnabled(false);
    this.isActivePlay = false;
  }

  private assignRestartPossession(team: 'home' | 'away'): void {
    const targetId = team === 'home' ? 'home_cf_6' : 'away_cf_6';
    const ai = this.aiMap.get(targetId);
    if (!ai) return;
    if (this.ballAttachment.isAttached()) {
      this.ballAttachment.detachToWorld(_releaseOrigin);
    }
    this.carrierKind = 'ai';
    this.carrierAiId = targetId;
    this.carrierTeam = team;
    this.intendedReceiverId = null;
    ai.setHasBall(true);
    this.ballAttachment.attachTo(ai.getRightHandSocket());
    this.homeCoordinator.invalidateDecisions(true);
    this.awayCoordinator.invalidateDecisions(true);
  }

  private resetAllAthletesToHome(): void {
    this.activeHumanId = HUMAN_AGENT_ID;
    this.lastSwitchedFromId = null;
    this.humanFallbackCarrierTimer = 0;
    this.player.resetToHome(
      HUMAN_ROSTER_ENTRY.homeX,
      HUMAN_ROSTER_ENTRY.homeZ,
      HUMAN_ROSTER_ENTRY.initialYaw,
    );
    const snap = this.player.getSnapshot();
    this.humanAgentView.isHuman = true;
    this.humanAgentView.x = snap.x;
    this.humanAgentView.z = snap.z;
    this.humanAgentView.yaw = snap.yaw;
    this.humanAgentView.vx = 0;
    this.humanAgentView.vz = 0;
    this.humanAgentView.hasBall = false;
    for (let i = 0; i < this.aiPlayers.length; i++) {
      this.aiPlayers[i].resetToHome();
      this.aiPlayers[i].setHumanActive(false);
    }
  }

  public startMatchOpening(): void {
    // Unlock procedural Web Audio inside user gesture (PLAY click)
    this.soundEngine.unlock();
    if (this.matchFlow.isSequenceRunning()) return;

    this.preparePostGoalRestart();
    this.resetAllAthletesToHome();
    this.homeCoordinator.resetIntelligence();
    this.awayCoordinator.resetIntelligence();
    this.officials.resetToEntrances();

    this.matchFlow.startOpeningSequence();
    this.reportMatchStatusIfChanged();
    this.reportBallStatusIfChanged();
  }

  public restartMatch(): void {
    this.soundEngine.unlock();
    this.preparePostGoalRestart();
    this.resetAllAthletesToHome();
    this.homeCoordinator.resetIntelligence();
    this.awayCoordinator.resetIntelligence();
    this.officials.resetToEntrances();
    this.matchFlow.resetToPreMatch();
    this.matchFlow.startOpeningSequence();
    this.reportMatchStatusIfChanged();
    this.reportBallStatusIfChanged();
  }

  public resetToMenu(): void {
    this.preparePostGoalRestart();
    this.resetAllAthletesToHome();
    this.homeCoordinator.resetIntelligence();
    this.awayCoordinator.resetIntelligence();
    this.lastShotTeam = null;
    this.lastShotLabel = null;
    this.matchFlow.resetToPreMatch();
    this.officials.resetToEntrances();
    this.reportMatchStatusIfChanged();
    this.reportBallStatusIfChanged();
  }

  public toggleMatchPause(): MatchState {
    const next = this.matchFlow.togglePause();
    this.reportMatchStatusIfChanged();
    return next;
  }

  public getMatchFlowSnapshot(): MatchFlowSnapshot {
    return this.latestMatchSnap;
  }

  public getRefereeWorldPosition(out: THREE.Vector3): THREE.Vector3 {
    return this.officials.getRefereeWorldPosition(out);
  }

  public setModalInputLocked(locked: boolean): void {
    this.player.setModalInputLocked(locked);
  }

  public setPlayerControlsEnabled(enabled: boolean): void {
    this.isActivePlay = enabled;
    this.player.setControlsEnabled(enabled);
  }

  public setTouchInput(input: TouchInputState): void {
    this.player.setTouchInput(input);
  }

  private getActiveHumanHandSocket(): THREE.Group {
    if (this.activeHumanId === HUMAN_AGENT_ID) {
      return this.player.getRightHandSocket();
    }
    return this.aiMap.get(this.activeHumanId)?.getRightHandSocket() ?? this.player.getRightHandSocket();
  }

  private getActiveHumanSnapshot(): SwimPhysicsSnapshot {
    if (this.activeHumanId === HUMAN_AGENT_ID) {
      return this.player.getSnapshot();
    }
    return this.aiMap.get(this.activeHumanId)?.getSnapshot() ?? this.player.getSnapshot();
  }

  private getActiveHumanRosterEntry() {
    if (this.activeHumanId === HUMAN_AGENT_ID) {
      return HUMAN_ROSTER_ENTRY;
    }
    return this.aiMap.get(this.activeHumanId)?.entry ?? HUMAN_ROSTER_ENTRY;
  }

  public getActivePlayerLabel(): string {
    const entry = this.getActiveRosterLabelEntry();
    return `#${entry.capNumber} ${POSITION_SHORT_LABELS[entry.position]}`;
  }

  private getRosterEntryForId(agentId: string) {
    if (agentId === HUMAN_AGENT_ID) return HUMAN_ROSTER_ENTRY;
    return this.aiMap.get(agentId)?.entry ?? HUMAN_ROSTER_ENTRY;
  }

  private getActiveRosterLabelEntry() {
    return this.getRosterEntryForId(this.activeHumanId);
  }

  public getPlayerSnapshot(): SwimPhysicsSnapshot {
    return this.getActiveHumanSnapshot();
  }

  public getActiveHumanId(): string {
    return this.activeHumanId;
  }

  /**
   * Seamlessly transfers human control in-place to the best eligible Home field teammate
   * without resetting positions, cap numbers, or dropping possession.
   */
  public switchPlayer(): boolean {
    if (!this.latestMatchSnap.areControlsUnlocked || this.matchFlow.isPaused()) return false;

    const prevId = this.activeHumanId;
    let nextId: string | null = null;

    // 1. If a Home AI field teammate currently holds the ball, switch directly onto the ball carrier
    if (
      this.carrierTeam === 'home' &&
      this.carrierKind === 'ai' &&
      this.carrierAiId &&
      this.carrierAiId !== prevId
    ) {
      const carrierAi = this.aiMap.get(this.carrierAiId);
      if (carrierAi && !carrierAi.entry.isGoalkeeper) {
        nextId = this.carrierAiId;
      }
    }

    // 2. Otherwise pick the closest Home non-goalkeeper field teammate to the live ball
    if (!nextId) {
      const bx = this.ballPhysics.position.x;
      const bz = this.ballPhysics.position.z;
      const candidates: { id: string; dist: number }[] = [];
      for (let i = 0; i < this.allAgentViews.length; i++) {
        const a = this.allAgentViews[i];
        if (a.team !== 'home' || a.isGoalkeeper || a.id === prevId) continue;
        candidates.push({ id: a.id, dist: Math.hypot(a.x - bx, a.z - bz) });
      }
      candidates.sort((a, b) => a.dist - b.dist);
      if (candidates.length > 0) {
        const recentBackSwitch =
          this.simElapsedSeconds - this.lastSwitchSimTime < 2.5 &&
          candidates.length > 1 &&
          candidates[0].id === this.lastSwitchedFromId &&
          candidates[1].dist <= candidates[0].dist + 4.0;
        nextId = recentBackSwitch ? candidates[1].id : candidates[0].id;
      }
    }

    if (!nextId || nextId === prevId) return false;

    // Cleanly cancel transient action wind-ups on switch without altering ball world state
    this.pickupAnim.cancel();
    this.shootingAnim.cancel();
    this.passingAnim.cancel();
    this.stealSystem.reset();
    this.lastStealJumpLift = 0;
    this.lastStealArmExt = 0;
    this.lastStealProgress = 0;
    this.lastStealFeedback = null;
    this.shotCharge = 0;

    // Preserve held ball ownership across the human/AI boundary seamlessly
    if (this.carrierKind === 'human') {
      // Previous human was holding the ball -> hand off carrier ownership to prevId as AI teammate
      this.carrierKind = 'ai';
      this.carrierAiId = prevId;
      if (prevId === HUMAN_AGENT_ID) {
        this.humanFallbackCarrierTimer = 0;
      } else {
        this.aiMap.get(prevId)?.setHasBall(true);
      }
    } else if (this.carrierKind === 'ai' && this.carrierAiId === nextId) {
      // Target teammate already holds the ball -> convert cleanly to human possession
      this.aiMap.get(nextId)?.cancelBallActions();
      this.aiMap.get(nextId)?.setHasBall(false);
      this.carrierKind = 'human';
      this.carrierAiId = null;
    }

    this.activeHumanId = nextId;
    this.lastSwitchedFromId = prevId;
    this.lastSwitchSimTime = this.simElapsedSeconds;

    if (prevId !== HUMAN_AGENT_ID) {
      this.aiMap.get(prevId)?.setHumanActive(false);
    }
    this.humanAgentView.isHuman = nextId === HUMAN_AGENT_ID;
    if (nextId !== HUMAN_AGENT_ID) {
      this.aiMap.get(nextId)?.setHumanActive(true);
    }

    this.ballState = this.carrierKind === 'human' ? 'holding' : 'loose';
    this.aiAlertFeedback = `Switched → ${this.getActivePlayerLabel()}`;
    this.aiAlertFeedbackTimer = 1.1;

    this.homeCoordinator.invalidateDecisions(false);
    this.reportBallStatusIfChanged();
    this.reportMatchStatusIfChanged();
    return true;
  }

  public getStealState(): StealState {
    return this.stealSystem.getState();
  }

  private buildStealTriggerInput(): {
    isLivePlay: boolean;
    humanHasBall: boolean;
    carrierTeam: 'none' | 'home' | 'away';
    carrierId: string | null;
    stealerX: number;
    stealerZ: number;
    carrierX: number | null;
    carrierZ: number | null;
  } {
    const snap = this.getActiveHumanSnapshot();
    let carrierX: number | null = null;
    let carrierZ: number | null = null;
    if (this.carrierKind === 'ai' && this.carrierAiId) {
      if (this.carrierAiId === HUMAN_AGENT_ID) {
        const hv = this.player.getSnapshot();
        carrierX = hv.x;
        carrierZ = hv.z;
      } else {
        const carrier = this.aiMap.get(this.carrierAiId);
        if (carrier) {
          const view = carrier.syncAgentView();
          carrierX = view.x;
          carrierZ = view.z;
        }
      }
    }
    const mState = this.latestMatchSnap.state;
    const isLive =
      !this.matchFlow.isPaused() &&
      this.latestMatchSnap.isPickupAllowed &&
      (mState === 'KICKOFF' ||
        mState === 'BALL_CONTEST' ||
        mState === 'POSSESSION_ESTABLISHED' ||
        mState === 'MATCH_IN_PROGRESS');

    return {
      isLivePlay: isLive,
      humanHasBall: this.carrierKind === 'human',
      carrierTeam: this.carrierTeam,
      carrierId: this.carrierKind === 'ai' ? this.carrierAiId : null,
      stealerX: snap.x,
      stealerZ: snap.z,
      carrierX,
      carrierZ,
    };
  }

  public requestStealBall(): boolean {
    if (this.ballState !== 'loose' || this.humanDislodgedTimer > 0) return false;
    const triggered = this.stealSystem.triggerAttempt(this.buildStealTriggerInput());
    if (triggered) {
      this.lastStealFeedback = 'Steal Attempt!';
      this.reportBallStatusIfChanged();
    }
    return triggered;
  }

  private canHumanAttemptSteal(): boolean {
    if (this.ballState !== 'loose' || this.humanDislodgedTimer > 0) return false;
    return this.stealSystem.canActivate(this.buildStealTriggerInput());
  }

  public getBallStatus(): BallHudStatus {
    const snap = this.getActiveHumanSnapshot();
    const activePlayerLabel = this.getActivePlayerLabel();
    const canPickup =
      this.humanPickupLockoutTimer <= 0 &&
      this.carrierKind === 'none' &&
      this.ballState === 'loose' &&
      this.pendingPickupAiId === null &&
      this.ballAttachment.canPickup(
        snap.x,
        snap.z,
        this.ballPhysics.position.x,
        this.ballPhysics.position.z,
      );

    return {
      mode: this.ballState,
      canPickup,
      canSteal: this.canHumanAttemptSteal(),
      possession: this.carrierTeam,
      carrierLabel: this.getCarrierLabel(),
      activePlayerLabel,
      shotCharge: this.shotCharge,
      stealState: this.stealSystem.getState(),
      stealFeedback: this.lastStealFeedback ?? this.aiAlertFeedback,
    };
  }

  public requestPickupBall(): void {
    if (!this.latestMatchSnap.isPickupAllowed || this.humanPickupLockoutTimer > 0) return;
    if (this.ballState !== 'loose' || this.carrierKind !== 'none') return;
    const snap = this.getActiveHumanSnapshot();
    if (
      !this.ballAttachment.canPickup(
        snap.x,
        snap.z,
        this.ballPhysics.position.x,
        this.ballPhysics.position.z,
      )
    ) {
      return;
    }
    this.pendingPickupAiId = null;
    this.shotCharge = 0;
    this.ballState = 'pickup';
    this.pickupAnim.start();
    this.reportBallStatusIfChanged();
  }

  public startChargeShot(): boolean {
    if (this.ballState !== 'holding' || this.carrierKind !== 'human') return false;
    this.shotCharge = 0;
    this.ballState = 'charging';
    this.reportBallStatusIfChanged();
    return true;
  }

  public releaseChargeShot(): void {
    if (this.ballState !== 'charging') return;
    if (this.carrierKind !== 'human') {
      this.shotCharge = 0;
      this.ballState = 'loose';
      this.reportBallStatusIfChanged();
      return;
    }
    const chargedPower = THREE.MathUtils.clamp(this.shotCharge, 0, 1);
    this.shotCharge = 0;
    this.ballState = 'shooting';
    this.shootingAnim.startFromCharge(chargedPower);
    this.reportBallStatusIfChanged();
  }

  public cancelChargeShot(): void {
    if (this.ballState !== 'charging') return;
    this.shotCharge = 0;
    this.ballState = this.carrierKind === 'human' ? 'holding' : 'loose';
    this.reportBallStatusIfChanged();
  }

  public requestShootBall(): void {
    if (this.ballState !== 'holding' || this.carrierKind !== 'human') return;
    this.shotCharge = 0;
    this.ballState = 'shooting';
    this.shootingAnim.start(0.72);
    this.reportBallStatusIfChanged();
  }

  public requestPassBall(): void {
    if (this.ballState !== 'holding' || this.carrierKind !== 'human') return;
    this.shotCharge = 0;
    this.ballState = 'passing';
    this.passingAnim.start();
    this.reportBallStatusIfChanged();
  }

  public requestDropBall(): void {
    if (this.ballState !== 'holding' && this.ballState !== 'pickup' && this.ballState !== 'charging') {
      return;
    }

    this.pickupAnim.cancel();
    this.shotCharge = 0;
    if (this.carrierKind === 'human' && this.ballAttachment.isAttached()) {
      this.ballAttachment.detachToWorld(_releaseOrigin);
      const snap = this.getActiveHumanSnapshot();
      _forwardDir.set(Math.sin(snap.yaw), 0, Math.cos(snap.yaw));
      _launchVel.set(_forwardDir.x * 0.9, 0.35, _forwardDir.z * 0.9);
      const waveY = this.getWaveHeightFn(_releaseOrigin.x, _releaseOrigin.z);
      this.ballPhysics.launch(_releaseOrigin, _launchVel, 1.4, 0.2, 0, waveY);
      this.carrierKind = 'none';
      this.carrierTeam = 'none';
      this.lastThrowerId = this.activeHumanId;
      this.lastThrowTime = this.simElapsedSeconds;
    }

    this.ballState = 'loose';
    this.reportBallStatusIfChanged();
  }

  private reportBallStatusIfChanged(): void {
    const status = this.getBallStatus();
    const chargePct = Math.round(status.shotCharge * 100);
    if (
      status.mode !== this.lastReportedMode ||
      status.canPickup !== this.lastReportedCanPickup ||
      status.canSteal !== this.lastReportedCanSteal ||
      status.possession !== this.lastReportedPossession ||
      status.carrierLabel !== this.lastReportedCarrierLabel ||
      status.activePlayerLabel !== this.lastReportedBallActivePlayer ||
      chargePct !== this.lastReportedChargePercent ||
      status.stealState !== this.lastReportedStealState ||
      status.stealFeedback !== this.lastReportedStealFeedback
    ) {
      this.lastReportedMode = status.mode;
      this.lastReportedCanPickup = status.canPickup;
      this.lastReportedCanSteal = status.canSteal;
      this.lastReportedPossession = status.possession;
      this.lastReportedCarrierLabel = status.carrierLabel;
      this.lastReportedBallActivePlayer = status.activePlayerLabel;
      this.lastReportedChargePercent = chargePct;
      this.lastReportedStealState = status.stealState;
      this.lastReportedStealFeedback = status.stealFeedback;
      this.onBallStatusChanged?.(status);
    }
  }

  private syncBallContext(elapsedSeconds: number): void {
    const bs = this.ballPhysics.getSnapshot();
    this.ballContext.x = bs.x;
    this.ballContext.y = bs.y;
    this.ballContext.z = bs.z;
    this.ballContext.vx = bs.vx;
    this.ballContext.vy = bs.vy;
    this.ballContext.vz = bs.vz;
    this.ballContext.inWater = bs.inWater;
    this.ballContext.speed = bs.speed;
    this.ballContext.possession = this.carrierTeam;
    this.ballContext.carrierId =
      this.carrierKind === 'human'
        ? this.activeHumanId
        : this.carrierKind === 'ai'
          ? this.carrierAiId
          : null;
    this.ballContext.lastThrowerId = this.lastThrowerId;
    this.ballContext.lastThrowTime = this.lastThrowTime;
    this.ballContext.intendedReceiverId = this.intendedReceiverId;
    this.ballContext.lastPassTime = this.lastPassTime;
    this.ballContext.elapsedSeconds = elapsedSeconds;
    const aiCharging =
      this.carrierKind === 'ai' && this.carrierAiId
        ? this.aiMap.get(this.carrierAiId)?.getTacticalState() === 'PREPARE_SHOT'
        : false;
    this.ballContext.carrierChargingShot = (this.carrierKind === 'human' && this.ballState === 'charging') || aiCharging;
  }

  private getCarrierLabel(): string | null {
    if (this.carrierKind === 'human') {
      const entry = this.getActiveRosterLabelEntry();
      return `You (#${entry.capNumber} ${POSITION_SHORT_LABELS[entry.position]})`;
    }
    if (this.carrierKind === 'ai' && this.carrierAiId) {
      if (this.carrierAiId === HUMAN_AGENT_ID) {
        return `Home #${HUMAN_ROSTER_ENTRY.capNumber} ${POSITION_SHORT_LABELS[HUMAN_ROSTER_ENTRY.position]}`;
      }
      const ai = this.aiMap.get(this.carrierAiId);
      if (ai) {
        const teamLabel = ai.entry.team === 'home' ? 'Home' : 'Away';
        return `${teamLabel} #${ai.entry.capNumber} ${POSITION_SHORT_LABELS[ai.entry.position]}`;
      }
    }
    return null;
  }

  private reportMatchStatusIfChanged(): void {
    const state = this.matchFlow.getState();
    const countdown = this.latestMatchSnap.countdown;
    const carrierLabel = this.getCarrierLabel();
    const activePlayerLabel = this.getActivePlayerLabel();
    const clockSec = Math.max(0, Math.ceil(this.latestMatchSnap.clockSeconds));
    if (
      state !== this.lastReportedMatchState ||
      countdown !== this.lastReportedCountdown ||
      this.carrierTeam !== this.lastReportedMatchPossession ||
      carrierLabel !== this.lastReportedMatchCarrierLabel ||
      activePlayerLabel !== this.lastReportedMatchActivePlayer ||
      this.latestMatchSnap.scoreHome !== this.lastReportedScoreHome ||
      this.latestMatchSnap.scoreAway !== this.lastReportedScoreAway ||
      this.latestMatchSnap.period !== this.lastReportedPeriod ||
      clockSec !== this.lastReportedClockSec ||
      this.latestMatchSnap.goalBannerActive !== this.lastReportedGoalBanner ||
      this.latestMatchSnap.foulCallActive !== this.lastReportedFoulActive ||
      this.latestMatchSnap.foulReason !== this.lastReportedFoulReason
    ) {
      this.lastReportedMatchState = state;
      this.lastReportedCountdown = countdown;
      this.lastReportedMatchPossession = this.carrierTeam;
      this.lastReportedMatchCarrierLabel = carrierLabel;
      this.lastReportedMatchActivePlayer = activePlayerLabel;
      this.lastReportedScoreHome = this.latestMatchSnap.scoreHome;
      this.lastReportedScoreAway = this.latestMatchSnap.scoreAway;
      this.lastReportedPeriod = this.latestMatchSnap.period;
      this.lastReportedClockSec = clockSec;
      this.lastReportedGoalBanner = this.latestMatchSnap.goalBannerActive;
      this.lastReportedFoulActive = this.latestMatchSnap.foulCallActive;
      this.lastReportedFoulReason = this.latestMatchSnap.foulReason;
      this.onMatchStatusChanged?.({
        state,
        countdown,
        possession: this.carrierTeam,
        attackingTeam: this.carrierTeam,
        carrierLabel,
        activePlayerLabel,
        isPaused: state === 'MATCH_PAUSED',
        scoreHome: this.latestMatchSnap.scoreHome,
        scoreAway: this.latestMatchSnap.scoreAway,
        period: this.latestMatchSnap.period,
        clockSeconds: this.latestMatchSnap.clockSeconds,
        lastScoringTeam: this.latestMatchSnap.lastScoringTeam,
        lastScorerLabel: this.latestMatchSnap.lastScorerLabel,
        goalBannerActive: this.latestMatchSnap.goalBannerActive,
        foulCallActive: this.latestMatchSnap.foulCallActive,
        foulReason: this.latestMatchSnap.foulReason,
        foulTeam: this.latestMatchSnap.foulTeam,
      });
    }
  }

  private areAllPlayersAtGoalLines(): boolean {
    for (let i = 0; i < this.allAgentViews.length; i++) {
      const a = this.allAgentViews[i];
      computeKickoffLineupAnchor(a.position, a.team, _kickoffAnchor);
      if (Math.hypot(a.x - _kickoffAnchor.x, a.z - _kickoffAnchor.z) > 1.35) {
        return false;
      }
    }
    return true;
  }

  private computeHumanLineupAutopilot(snap: SwimPhysicsSnapshot): SwimInput {
    computeKickoffLineupAnchor(HUMAN_ROSTER_ENTRY.position, 'home', _kickoffAnchor);
    const dx = _kickoffAnchor.x - snap.x;
    const dz = _kickoffAnchor.z - snap.z;
    const dist = Math.hypot(dx, dz);

    if (dist <= 0.48) {
      const fdx = 0 - snap.x;
      const fdz = 0 - snap.z;
      const desiredYaw = Math.atan2(fdx, fdz);
      let diff = desiredYaw - snap.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      _humanAutopilotScratch.forward = 0;
      _humanAutopilotScratch.turn = THREE.MathUtils.clamp(diff * 2.2, -1, 1);
      _humanAutopilotScratch.tread = Math.abs(diff) < 0.14;
      return _humanAutopilotScratch;
    }

    const desiredYaw = Math.atan2(dx, dz);
    let diff = desiredYaw - snap.yaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    _humanAutopilotScratch.turn = THREE.MathUtils.clamp(diff * 2.4, -1, 1);
    const alignment = Math.cos(diff);
    _humanAutopilotScratch.forward = alignment > 0.18 ? alignment * THREE.MathUtils.clamp(dist / 2.0, 0.38, 1.0) : 0;
    _humanAutopilotScratch.tread = false;
    return _humanAutopilotScratch;
  }

  private computeTargetSteerAutopilot(
    snap: SwimPhysicsSnapshot,
    targetX: number,
    targetZ: number,
    arriveRadius: number,
    faceX = targetX,
    faceZ = targetZ,
  ): SwimInput {
    const dx = targetX - snap.x;
    const dz = targetZ - snap.z;
    const dist = Math.hypot(dx, dz);

    if (dist <= arriveRadius) {
      const fdx = faceX - snap.x;
      const fdz = faceZ - snap.z;
      const faceYaw = Math.atan2(fdx, fdz);
      let fDiff = faceYaw - snap.yaw;
      while (fDiff > Math.PI) fDiff -= Math.PI * 2;
      while (fDiff < -Math.PI) fDiff += Math.PI * 2;
      _humanAutopilotScratch.forward = 0;
      _humanAutopilotScratch.turn = THREE.MathUtils.clamp(fDiff * 2.8, -1, 1);
      _humanAutopilotScratch.tread = Math.abs(fDiff) < 0.14;
      return _humanAutopilotScratch;
    }

    const desiredYaw = Math.atan2(dx, dz);
    let diff = desiredYaw - snap.yaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;

    _humanAutopilotScratch.turn = THREE.MathUtils.clamp(diff * 2.8, -1, 1);
    const alignment = Math.cos(diff);
    _humanAutopilotScratch.forward =
      alignment > 0.2 ? alignment * THREE.MathUtils.clamp(dist / 1.4, 0.55, 1.0) : 0;
    _humanAutopilotScratch.tread = false;
    return _humanAutopilotScratch;
  }

  public update(
    elapsedSeconds: number,
    deltaSeconds: number,
    cameraPosition?: THREE.Vector3,
  ): SwimPhysicsSnapshot {
    const isPaused = this.matchFlow.isPaused();
    const simDt = isPaused ? 0 : Math.min(Math.max(0, deltaSeconds), 0.05);
    this.simElapsedSeconds += simDt;
    const simTime = this.simElapsedSeconds;

    this.humanPickupLockoutTimer = Math.max(0, this.humanPickupLockoutTimer - simDt);
    this.humanDislodgedTimer = Math.max(0, this.humanDislodgedTimer - simDt);
    if (this.aiAlertFeedbackTimer > 0) {
      this.aiAlertFeedbackTimer = Math.max(0, this.aiAlertFeedbackTimer - simDt);
      if (this.aiAlertFeedbackTimer <= 0) {
        this.aiAlertFeedback = null;
      }
    }

    this.waterSurface.update(elapsedSeconds);

    // Advance MatchFlow state machine before updating athletes & officials
    const allLinedUp = this.areAllPlayersAtGoalLines();
    this.latestMatchSnap = this.matchFlow.update(
      simDt,
      allLinedUp,
      this.carrierTeam !== 'none',
    );
    const mState = this.latestMatchSnap.state;
    const isLineupPhase =
      mState === 'TEAMS_ENTERING' ||
      mState === 'POSITIONING' ||
      mState === 'WAITING_FOR_WHISTLE';
    const isKickoffSprint = mState === 'KICKOFF' || mState === 'BALL_CONTEST';
    const isOpenPlay =
      mState === 'KICKOFF' ||
      mState === 'BALL_CONTEST' ||
      mState === 'POSSESSION_ESTABLISHED' ||
      mState === 'MATCH_IN_PROGRESS';

    // Update poolside coaches & referee (all remain strictly outside the pool)
    this.officials.update(
      this.latestMatchSnap.coachesProgress,
      this.latestMatchSnap.refereeProgress,
      this.latestMatchSnap.refereeSignal,
      elapsedSeconds,
      simDt || 0.016,
    );

    // Refresh live ball world coordinates early for instant IK/approach steering
    if (this.ballAttachment.isAttached()) {
      this.ballAttachment.getHandWorldPosition(_ballWorldPos);
    } else {
      _ballWorldPos.copy(this.ballPhysics.position);
    }

    // Active human athlete snapshot (works identically for #7 or any switched Home field teammate)
    const activeHumanPreSnap = this.getActiveHumanSnapshot();
    const isPrimaryHuman7 = this.activeHumanId === HUMAN_AGENT_ID;
    const activeHumanAi = !isPrimaryHuman7 ? this.aiMap.get(this.activeHumanId) : undefined;

    // Enable/lock human controls seamlessly based on MatchFlow
    const stealStateNow = this.stealSystem.getState();
    const inApproachSteer =
      this.latestMatchSnap.areControlsUnlocked &&
      !isPaused &&
      this.stealSystem.isAttemptInFlight();
    const inRecoverySwim =
      this.latestMatchSnap.areControlsUnlocked &&
      !isPaused &&
      stealStateNow === 'BALL_RECOVERY';

    let activeHumanSteerOverride: SwimInput | null = null;
    if (inRecoverySwim && this.player.hasRecoveryCancelInput()) {
      this.stealSystem.reset();
      this.lastStealJumpLift = 0;
      this.lastStealArmExt = 0;
      this.lastStealProgress = 0;
      this.lastStealFeedback = null;
      this.player.setControlsEnabled(true);
      this.isActivePlay = true;
    } else if (inApproachSteer) {
      this.isActivePlay = true;
      this.player.setControlsEnabled(true);
      const targetCarrierId = this.stealSystem.getTargetCarrierId();
      let approachX = _ballWorldPos.x;
      let approachZ = _ballWorldPos.z;
      let arriveRadius = 0.65;
      if (targetCarrierId) {
        const cView = this.aiMap.get(targetCarrierId)?.syncAgentView();
        if (cView) {
          approachX = cView.x;
          approachZ = cView.z;
          arriveRadius = 1.24;
        }
      }
      activeHumanSteerOverride = this.computeTargetSteerAutopilot(
        activeHumanPreSnap,
        approachX,
        approachZ,
        arriveRadius,
        _ballWorldPos.x,
        _ballWorldPos.z,
      );
    } else if (inRecoverySwim) {
      this.isActivePlay = true;
      this.player.setControlsEnabled(true);
      activeHumanSteerOverride = this.computeTargetSteerAutopilot(
        activeHumanPreSnap,
        this.ballPhysics.position.x,
        this.ballPhysics.position.z,
        0.52,
      );
    } else if (this.latestMatchSnap.areControlsUnlocked && !isPaused) {
      this.isActivePlay = true;
      this.player.setControlsEnabled(true);
    } else if (isLineupPhase) {
      this.isActivePlay = false;
      this.player.setControlsEnabled(false);
      if (isPrimaryHuman7) {
        activeHumanSteerOverride = this.computeHumanLineupAutopilot(this.player.getSnapshot());
      }
    } else {
      this.isActivePlay = false;
      this.player.setControlsEnabled(false);
    }

    // Keep goals gently buoyant in sync with water waves
    const westWave = this.waterSurface.getWaveHeightAt(-ARENA_CONFIG.goal.lineX, 0);
    const eastWave = this.waterSurface.getWaveHeightAt(ARENA_CONFIG.goal.lineX, 0);
    this.westGoal.position.y = westWave * 0.55;
    this.westGoal.rotation.z = Math.sin(elapsedSeconds * 1.1) * 0.004;
    this.eastGoal.position.y = eastWave * 0.55;
    this.eastGoal.rotation.z = Math.sin(elapsedSeconds * 1.1 + 1.4) * 0.004;

    this.poolBasin.update(this.getWaveHeightFn, this.currentQuality);

    // Refresh agent views and ball context for AI awareness
    this.syncBallContext(simTime);
    const prevPlayer7Snap = this.player.getSnapshot();
    this.humanAgentView.isHuman = isPrimaryHuman7;
    this.humanAgentView.x = prevPlayer7Snap.x;
    this.humanAgentView.z = prevPlayer7Snap.z;
    this.humanAgentView.yaw = prevPlayer7Snap.yaw;
    this.humanAgentView.vx = prevPlayer7Snap.vx;
    this.humanAgentView.vz = prevPlayer7Snap.vz;
    this.humanAgentView.swimState = prevPlayer7Snap.state;
    this.humanAgentView.hasBall =
      (this.carrierKind === 'human' && isPrimaryHuman7) ||
      (this.carrierKind === 'ai' && this.carrierAiId === HUMAN_AGENT_ID);
    this.humanAgentView.tacticalState = isPrimaryHuman7
      ? this.ballState === 'pickup'
        ? 'COLLECT_BALL'
        : this.ballState === 'holding'
          ? 'HOLDING_BALL'
          : this.ballState === 'charging'
            ? 'PREPARE_SHOT'
            : this.ballState === 'shooting'
              ? 'SHOOT'
              : this.ballState === 'passing'
                ? 'PASS'
                : 'HOLD_POSITION'
      : this.humanAgentView.hasBall
        ? 'HOLDING_BALL'
        : 'SUPPORT_ATTACK';

    for (let i = 0; i < this.aiPlayers.length; i++) {
      this.aiPlayers[i].syncAgentView();
    }

    // -------------------------------------------------------------------------
    // ACTIVE HUMAN BALL ANIMATION POSE EVALUATION
    // -------------------------------------------------------------------------
    let pendingShootRelease = false;
    let pendingPassRelease = false;
    let pendingPickupAttach = false;
    let pickupCompletedThisFrame = false;

    const isCelebrating = mState === 'GOAL_SCORED' || mState === 'GOAL_CELEBRATION';
    const scoringTeam = this.latestMatchSnap.lastScoringTeam;

    this.ballPoseInput.jumpLift = 0;
    this.ballPoseInput.ikTargetWorld = null;
    this.ballPoseInput.ikWeight = 0;

    if (isCelebrating && scoringTeam) {
      this.ballPoseInput.kind = scoringTeam === 'home' ? 'celebrate' : 'disappointed';
      this.ballPoseInput.progress = 1;
    } else if (this.ballState === 'pickup') {
      const res = this.pickupAnim.update(simDt);
      this.ballPoseInput.kind = 'pickup';
      this.ballPoseInput.progress = res.progress;
      pendingPickupAttach = res.justAttached;
      if (res.completed) {
        pickupCompletedThisFrame = true;
        this.ballState = this.carrierKind === 'human' ? 'holding' : 'loose';
      }
    } else if (this.ballState === 'holding') {
      this.ballPoseInput.kind = 'holding';
      this.ballPoseInput.progress = 1;
    } else if (this.ballState === 'charging') {
      if (this.carrierKind !== 'human') {
        this.shotCharge = 0;
        this.ballState = 'loose';
        this.ballPoseInput.kind = 'none';
        this.ballPoseInput.progress = 0;
      } else {
        this.shotCharge = Math.min(1, this.shotCharge + simDt / MAX_SHOT_CHARGE_SECONDS);
        this.ballPoseInput.kind = 'charging';
        this.ballPoseInput.progress = this.shotCharge;
      }
    } else if (this.ballState === 'shooting') {
      const res = this.shootingAnim.update(simDt);
      this.ballPoseInput.kind = 'shooting';
      this.ballPoseInput.progress = res.progress;
      pendingShootRelease = res.justReleased;
      if (res.completed) {
        this.ballState = 'loose';
      }
    } else if (this.ballState === 'passing') {
      const res = this.passingAnim.update(simDt);
      this.ballPoseInput.kind = 'passing';
      this.ballPoseInput.progress = res.progress;
      pendingPassRelease = res.justReleased;
      if (res.completed) {
        this.ballState = 'loose';
      }
    } else if (
      isOpenPlay &&
      this.carrierKind !== 'human' &&
      (stealStateNow === 'STEAL_APPROACH' ||
        stealStateNow === 'STEAL_JUMP' ||
        stealStateNow === 'STEAL_ARM_EXTENSION' ||
        stealStateNow === 'STEAL_CONTACT' ||
        stealStateNow === 'BALL_DISLODGED' ||
        stealStateNow === 'LOOSE_BALL')
    ) {
      this.ballPoseInput.kind = 'steal_jump';
      this.ballPoseInput.progress = this.lastStealProgress;
      this.ballPoseInput.jumpLift = this.lastStealJumpLift;
      this.ballPoseInput.ikTargetWorld = _ballWorldPos;
      this.ballPoseInput.ikWeight = this.lastStealArmExt;
    } else if (isOpenPlay && stealStateNow === 'STEAL_FAILED') {
      this.ballPoseInput.kind = 'steal_failed';
      this.ballPoseInput.progress = this.lastStealProgress;
      this.ballPoseInput.jumpLift = this.lastStealJumpLift;
    } else if (this.humanDislodgedTimer > 0) {
      this.ballPoseInput.kind = 'dislodged';
      this.ballPoseInput.progress = 1 - this.humanDislodgedTimer / Math.max(0.01, this.humanDislodgedDuration);
    } else {
      this.ballPoseInput.kind = 'none';
      this.ballPoseInput.progress = 0;
    }

    // -------------------------------------------------------------------------
    // COORDINATED TEAM AI CONTEXT UPDATE (before driving fallback #7 or AI teammates)
    // -------------------------------------------------------------------------
    if (this.ballAttachment.isAttached()) {
      this.ballAttachment.getHandWorldPosition(_handWorldPos);
      this.ballPhysics.syncHeldPosition(_handWorldPos);
    }
    this.syncBallContext(simTime);
    this.matchSituation.period = this.latestMatchSnap.period;
    this.matchSituation.clockSeconds = this.latestMatchSnap.clockSeconds;
    this.matchSituation.scoreHome = this.latestMatchSnap.scoreHome;
    this.matchSituation.scoreAway = this.latestMatchSnap.scoreAway;
    this.matchSituation.isLivePlay = isOpenPlay;
    this.matchSituation.isStoppage = !isOpenPlay || isPaused;
    this.matchSituation.isRestart = this.latestMatchSnap.isPostGoalRestart || mState === 'KICKOFF';
    this.matchSituation.foulCallActive = this.latestMatchSnap.foulCallActive;
    this.matchSituation.foulTeam = this.latestMatchSnap.foulTeam;
    this.matchSituation.elapsedSeconds = simTime;

    this.homeCoordinator.update(
      simDt,
      simTime,
      this.ballContext,
      this.allAgentViews,
      isOpenPlay,
      this.matchSituation,
    );
    this.awayCoordinator.update(
      simDt,
      simTime,
      this.ballContext,
      this.allAgentViews,
      isOpenPlay,
      this.matchSituation,
    );

    // Drive #7 PlayerController: either as active human OR as AI teammate when switched away
    let player7Pose: BallPoseInput = this.ballPoseInput;
    if (isPrimaryHuman7) {
      this.player.setAutopilotInput(activeHumanSteerOverride);
      this.humanFallbackCarrierTimer = 0;
    } else {
      if (isCelebrating && scoringTeam) {
        player7Pose = { kind: scoringTeam === 'home' ? 'celebrate' : 'disappointed', progress: 1 };
      } else if (this.carrierKind === 'ai' && this.carrierAiId === HUMAN_AGENT_ID) {
        player7Pose = { kind: 'holding', progress: 1 };
        this.humanFallbackCarrierTimer += simDt;
        const p7Snap = this.player.getSnapshot();
        const activeSnap = this.getActiveHumanSnapshot();
        this.player.setAutopilotInput(
          this.computeTargetSteerAutopilot(
            p7Snap,
            THREE.MathUtils.clamp(p7Snap.x + 2.5, -9.5, 9.5),
            THREE.MathUtils.clamp(p7Snap.z, -6.5, 6.5),
            1.0,
            activeSnap.x,
            activeSnap.z,
          ),
        );
        // After brief 1.5s settle, automatically outlet pass cleanly to active human teammate
        if (this.humanFallbackCarrierTimer >= 1.5 && isOpenPlay) {
          this.humanFallbackCarrierTimer = 0;
          this.ballAttachment.detachToWorld(_releaseOrigin);
          this.carrierKind = 'none';
          this.carrierAiId = null;
          this.carrierTeam = 'none';
          this.lastThrowerId = HUMAN_AGENT_ID;
          this.lastThrowTime = simTime;
          this.intendedReceiverId = this.activeHumanId;
          this.lastPassTime = simTime;
          this.homeCoordinator.recordPass(HUMAN_AGENT_ID, this.activeHumanId, simTime);
          const dx = activeSnap.x + activeSnap.vx * 0.35 - _releaseOrigin.x;
          const dz = activeSnap.z + activeSnap.vz * 0.35 - _releaseOrigin.z;
          const dist = Math.max(0.5, Math.hypot(dx, dz));
          const speed = THREE.MathUtils.clamp(dist * 1.15, 5.2, 8.8);
          const flightTime = THREE.MathUtils.clamp(dist / speed, 0.35, 1.3);
          const vy = THREE.MathUtils.clamp(
            (0.35 - _releaseOrigin.y + 0.5 * 9.81 * flightTime * flightTime) / flightTime,
            2.2,
            5.8,
          );
          _launchVel.set((dx / dist) * speed, vy, (dz / dist) * speed);
          const waveY = this.getWaveHeightFn(_releaseOrigin.x, _releaseOrigin.z);
          this.ballPhysics.launch(
            _releaseOrigin,
            _launchVel,
            -(dz / dist) * PassingAnimation.LAUNCH_BACKSPIN,
            0.35,
            (dx / dist) * PassingAnimation.LAUNCH_BACKSPIN,
            waveY,
          );
          this.soundEngine.playSplash(0.36);
        }
      } else {
        this.humanFallbackCarrierTimer = 0;
        player7Pose = { kind: 'none', progress: 0 };
        const p7Order = this.homeCoordinator.getOrder(HUMAN_AGENT_ID);
        if (isLineupPhase) {
          this.player.setAutopilotInput(this.computeHumanLineupAutopilot(prevPlayer7Snap));
        } else if (p7Order) {
          this.player.setAutopilotInput(
            this.computeTargetSteerAutopilot(
              prevPlayer7Snap,
              p7Order.targetX,
              p7Order.targetZ,
              p7Order.arriveRadius,
              p7Order.faceX,
              p7Order.faceZ,
            ),
          );
        } else {
          this.player.setAutopilotInput(null);
        }
      }
    }

    this.player.update(
      simDt,
      elapsedSeconds,
      this.getWaveHeightFn,
      player7Pose,
      isPrimaryHuman7,
    );
    this.player.group.updateMatrixWorld(true);

    // Update all 13 AIPlayerControllers (yielding humanOverride to whichever Home field player is activeHumanId)
    const activeHumanUserInput = activeHumanSteerOverride ?? this.player.getUserSwimInput();
    for (let i = 0; i < this.aiPlayers.length; i++) {
      const ai = this.aiPlayers[i];
      const isSwitchedHuman = !isPrimaryHuman7 && ai.entry.id === this.activeHumanId;
      const coordinator = ai.entry.team === 'home' ? this.homeCoordinator : this.awayCoordinator;
      let kickoffOverride: AIKickoffOverride | null = null;
      const restartTeam = this.latestMatchSnap.restartPossessionTeam;

      if (!isSwitchedHuman && isLineupPhase) {
        computeKickoffLineupAnchor(ai.entry.position, ai.entry.team, _kickoffAnchor);
        if (
          this.latestMatchSnap.isPostGoalRestart &&
          restartTeam === ai.entry.team &&
          ai.entry.position === 'center_forward'
        ) {
          _kickoffAnchor.x = restartTeam === 'home' ? -1.85 : 1.85;
          _kickoffAnchor.z = 0;
        }
        _kickoffOverrideScratch.mode = 'lineup';
        _kickoffOverrideScratch.targetX = _kickoffAnchor.x;
        _kickoffOverrideScratch.targetZ = _kickoffAnchor.z;
        _kickoffOverrideScratch.faceX = 0;
        _kickoffOverrideScratch.faceZ = 0;
        kickoffOverride = _kickoffOverrideScratch;
      } else if (
        !isSwitchedHuman &&
        isKickoffSprint &&
        this.carrierKind === 'none' &&
        (ai.entry.id === 'home_cf_6' || ai.entry.id === 'away_cf_6')
      ) {
        _kickoffOverrideScratch.mode = 'sprint_ball';
        _kickoffOverrideScratch.targetX = this.ballPhysics.position.x;
        _kickoffOverrideScratch.targetZ = this.ballPhysics.position.z;
        _kickoffOverrideScratch.faceX = this.ballPhysics.position.x;
        _kickoffOverrideScratch.faceZ = this.ballPhysics.position.z;
        kickoffOverride = _kickoffOverrideScratch;
      }

      const aiCelebrationPose =
        isCelebrating && scoringTeam
          ? ai.entry.team === scoringTeam
            ? 'celebrate'
            : 'disappointed'
          : null;

      ai.update(
        simDt,
        simTime,
        this.ballContext,
        this.allAgentViews,
        coordinator,
        this.getWaveHeightFn,
        this.aiCallbacks,
        isOpenPlay,
        kickoffOverride,
        aiCelebrationPose,
        isSwitchedHuman ? { input: activeHumanUserInput, ballPose: this.ballPoseInput } : null,
      );
    }

    const activePlayerSnap = this.getActiveHumanSnapshot();
    const activeHandSocket = this.getActiveHumanHandSocket();

    let humanAttachedThisFrame = false;
    if (pendingPickupAttach && this.carrierKind === 'none') {
      this.carrierKind = 'human';
      this.carrierAiId = null;
      this.carrierTeam = 'home';
      this.intendedReceiverId = null;
      humanAttachedThisFrame = true;
      this.homeCoordinator.invalidateDecisions(true);
      this.awayCoordinator.invalidateDecisions(true);
      const waveY = this.getWaveHeightFn(this.ballPhysics.position.x, this.ballPhysics.position.z);
      this.ballInteraction.triggerSplash(
        this.ballPhysics.position.x,
        this.ballPhysics.position.z,
        waveY,
        0.42,
      );
      this.soundEngine.playSplash(0.5);
      this.ballAttachment.attachTo(activeHandSocket);
    }

    // -------------------------------------------------------------------------
    // PHASE 12: PHYSICAL BALL DISLODGING, DEFENSIVE CONTACT & RECOVERY SYSTEM
    // -------------------------------------------------------------------------
    activeHandSocket.updateWorldMatrix(true, false);
    _stealerHandWorldPos.setFromMatrixPosition(activeHandSocket.matrixWorld);

    let carrierX: number | null = null;
    let carrierZ: number | null = null;
    let carrierYaw: number | null = null;
    if (this.carrierKind === 'ai' && this.carrierAiId) {
      if (this.carrierAiId === HUMAN_AGENT_ID) {
        const hv = this.player.getSnapshot();
        carrierX = hv.x;
        carrierZ = hv.z;
        carrierYaw = hv.yaw;
      } else {
        const oppCarrier = this.aiMap.get(this.carrierAiId);
        if (oppCarrier) {
          const oppView = oppCarrier.syncAgentView();
          carrierX = oppView.x;
          carrierZ = oppView.z;
          carrierYaw = oppView.yaw;
        }
      }
    }

    if (this.ballAttachment.isAttached()) {
      this.ballAttachment.getHandWorldPosition(_ballWorldPos);
    } else {
      _ballWorldPos.copy(this.ballPhysics.position);
    }

    const stealRes = this.stealSystem.update({
      dt: simDt,
      isLivePlay: isOpenPlay && !isPaused,
      humanHasBall: this.carrierKind === 'human',
      carrierTeam: this.carrierTeam,
      carrierId: this.carrierKind === 'ai' ? this.carrierAiId : null,
      ballX: _ballWorldPos.x,
      ballY: _ballWorldPos.y,
      ballZ: _ballWorldPos.z,
      stealerX: activePlayerSnap.x,
      stealerZ: activePlayerSnap.z,
      stealerYaw: activePlayerSnap.yaw,
      stealerVx: activePlayerSnap.vx,
      stealerVz: activePlayerSnap.vz,
      stealerHandWorld: _stealerHandWorldPos,
      ballWorld: _ballWorldPos,
      carrierX,
      carrierZ,
      carrierYaw,
      isHumanPickupActive: this.pickupAnim.isActive(),
      humanPickupCompleted: pickupCompletedThisFrame,
      humanJustAttached: humanAttachedThisFrame,
    });
    this.lastStealFeedback = stealRes.feedbackLabel;
    this.lastStealJumpLift = stealRes.jumpLiftMeters;
    this.lastStealArmExt = stealRes.armExtensionWeight;
    this.lastStealProgress = stealRes.stateProgress;

    if (stealRes.targetCarrierId && this.stealSystem.isAttemptInFlight()) {
      this.aiMap.get(stealRes.targetCarrierId)?.notifyStealThreat(activePlayerSnap.x, activePlayerSnap.z);
    }

    if (stealRes.justJumped) {
      if (carrierX !== null && carrierZ !== null) {
        const gap = Math.hypot(carrierX - activePlayerSnap.x, carrierZ - activePlayerSnap.z);
        if (gap > 1.38) {
          if (isPrimaryHuman7) {
            this.player.applyStealImpulse(STEAL_CONFIG.approachBurstSpeed);
          } else {
            activeHumanAi?.applyStealImpulse(STEAL_CONFIG.approachBurstSpeed);
          }
        }
      }
      if (isPrimaryHuman7) {
        this.player.emitStealSplash(0.92);
      } else {
        activeHumanAi?.emitStealSplash(0.92);
      }
      this.soundEngine.playSplash(0.74);
    }

    if (stealRes.justLandedInWater) {
      if (isPrimaryHuman7) {
        this.player.emitStealSplash(0.65);
      } else {
        activeHumanAi?.emitStealSplash(0.65);
      }
      this.soundEngine.playSplash(0.45);
    }

    if (stealRes.justContactedBall) {
      this.soundEngine.playSplash(0.32);
    }

    if (stealRes.foulTriggered) {
      this.matchFlow.triggerDefensiveFoul('home', stealRes.foulTriggered);
      this.reportMatchStatusIfChanged();
    }

    if (stealRes.justDislodged && stealRes.dislodgedCarrierId) {
      const victim = this.aiMap.get(stealRes.dislodgedCarrierId);
      if (victim && this.carrierKind === 'ai' && this.carrierAiId === stealRes.dislodgedCarrierId) {
        this.ballAttachment.detachToWorld(_releaseOrigin);
        victim.triggerDislodgedReaction(
          STEAL_CONFIG.opponentRecoilSeconds,
          STEAL_CONFIG.opponentPickupLockoutSeconds,
        );
        this.carrierKind = 'none';
        this.carrierAiId = null;
        this.carrierTeam = 'none';
        this.lastThrowerId = null;
        this.intendedReceiverId = null;

        const waveY = this.getWaveHeightFn(_releaseOrigin.x, _releaseOrigin.z);
        this.ballPhysics.launch(
          _releaseOrigin,
          stealRes.knockVelocity,
          2.4,
          0.8,
          -1.8,
          waveY,
        );
        this.ballInteraction.triggerSplash(_releaseOrigin.x, _releaseOrigin.z, waveY, 0.58);
        this.soundEngine.playSplash(0.65);

        this.homeCoordinator.invalidateDecisions(true);
        this.awayCoordinator.invalidateDecisions(true);
      }
    }

    if (
      stealRes.wantsStartRecoveryPickup &&
      this.carrierKind === 'none' &&
      this.ballState === 'loose' &&
      !this.pickupAnim.isActive()
    ) {
      this.pendingPickupAiId = null;
      this.shotCharge = 0;
      this.ballState = 'pickup';
      this.player.setAutopilotInput(null);
      this.pickupAnim.start(STEAL_CONFIG.recoveryPickupDuration);
    }

    if (pendingShootRelease && this.carrierKind === 'human') {
      this.ballAttachment.detachToWorld(_releaseOrigin);
      this.carrierKind = 'none';
      this.carrierTeam = 'none';
      this.lastThrowerId = this.activeHumanId;
      this.lastThrowTime = simTime;
      this.lastShotTeam = 'home';
      const entry = this.getActiveRosterLabelEntry();
      this.lastShotLabel = `You (#${entry.capNumber} ${POSITION_SHORT_LABELS[entry.position]})`;
      _forwardDir.set(Math.sin(activePlayerSnap.yaw), 0, Math.cos(activePlayerSnap.yaw));
      const launchParams = computeShotLaunchParams(this.shootingAnim.getLaunchPower());
      _launchVel.set(
        _forwardDir.x * launchParams.speed + activePlayerSnap.vx * 0.45,
        launchParams.lift,
        _forwardDir.z * launchParams.speed + activePlayerSnap.vz * 0.45,
      );
      const estTargetZ = THREE.MathUtils.clamp(_releaseOrigin.z + _forwardDir.z * 2.5, -1.6, 1.6);
      const estTargetY = THREE.MathUtils.clamp(launchParams.lift * 0.24, 0.25, 0.95);
      this.awayCoordinator.observeOpponentShot(_releaseOrigin.x, _releaseOrigin.z, estTargetY, estTargetZ);
      const waveY = this.getWaveHeightFn(_releaseOrigin.x, _releaseOrigin.z);
      this.ballPhysics.launch(
        _releaseOrigin,
        _launchVel,
        -_forwardDir.z * launchParams.backspin,
        0.6,
        _forwardDir.x * launchParams.backspin,
        waveY,
      );
      this.soundEngine.playSplash(0.68);
    }

    if (pendingPassRelease && this.carrierKind === 'human') {
      this.ballAttachment.detachToWorld(_releaseOrigin);
      this.carrierKind = 'none';
      this.carrierTeam = 'none';
      this.lastThrowerId = this.activeHumanId;
      this.lastThrowTime = simTime;
      _forwardDir.set(Math.sin(activePlayerSnap.yaw), 0, Math.cos(activePlayerSnap.yaw));
      let likelyReceiverId: string | null = null;
      let bestAlign = 0.72;
      for (let i = 0; i < this.allAgentViews.length; i++) {
        const mate = this.allAgentViews[i];
        if (mate.team !== 'home' || mate.isGoalkeeper || mate.id === this.activeHumanId) continue;
        const dx = mate.x - _releaseOrigin.x;
        const dz = mate.z - _releaseOrigin.z;
        const d = Math.hypot(dx, dz);
        if (d < 1.5 || d > 13.5) continue;
        const dot = (_forwardDir.x * dx + _forwardDir.z * dz) / d;
        if (dot > bestAlign) {
          bestAlign = dot;
          likelyReceiverId = mate.id;
        }
      }
      if (likelyReceiverId) {
        this.intendedReceiverId = likelyReceiverId;
        this.lastPassTime = simTime;
        this.homeCoordinator.recordPass(this.activeHumanId, likelyReceiverId, simTime);
        this.awayCoordinator.observeOpponentPass(this.activeHumanId, likelyReceiverId);
      }
      _launchVel.set(
        _forwardDir.x * PassingAnimation.LAUNCH_SPEED + activePlayerSnap.vx * 0.35,
        PassingAnimation.LAUNCH_LIFT,
        _forwardDir.z * PassingAnimation.LAUNCH_SPEED + activePlayerSnap.vz * 0.35,
      );
      const waveY = this.getWaveHeightFn(_releaseOrigin.x, _releaseOrigin.z);
      this.ballPhysics.launch(
        _releaseOrigin,
        _launchVel,
        -_forwardDir.z * PassingAnimation.LAUNCH_BACKSPIN,
        0.35,
        _forwardDir.x * PassingAnimation.LAUNCH_BACKSPIN,
        waveY,
      );
      this.soundEngine.playSplash(0.36);
    }

    // -------------------------------------------------------------------------
    // PLAYER-TO-PLAYER COLLISION RESOLUTION (Zero overlapping athletes)
    // -------------------------------------------------------------------------
    const postUpdateP7 = this.player.getSnapshot();
    this.humanAgentView.x = postUpdateP7.x;
    this.humanAgentView.z = postUpdateP7.z;
    for (let i = 0; i < this.aiPlayers.length; i++) {
      this.aiPlayers[i].syncAgentView();
    }
    resolvePlayerCollisions(this.allAgentViews, 3);

    // -------------------------------------------------------------------------
    // BALL PHYSICS, GOALKEEPER DEFLECTIONS & WATER INTERACTION
    // -------------------------------------------------------------------------
    const isHeld = this.ballAttachment.isAttached();
    const ballWaveY = this.getWaveHeightFn(this.ballPhysics.position.x, this.ballPhysics.position.z);

    if (isHeld) {
      this.ballAttachment.getHandWorldPosition(_handWorldPos);
      this.ballPhysics.syncHeldPosition(_handWorldPos);
    } else {
      const ballSnap = this.ballPhysics.update(simDt, ballWaveY, this.ball.group);
      if (ballSnap.hitGoalFrame) {
        this.soundEngine.playPostClang();
      }

      // Swept physical shot deflection check against both goalkeepers BEFORE goal detection
      let deflectedThisStep = false;
      for (let i = 0; i < this.aiPlayers.length; i++) {
        const ai = this.aiPlayers[i];
        if (!ai.goalkeeperAI) continue;
        const view = ai.syncAgentView();
        if (
          ai.goalkeeperAI.tryDeflectShotSwept(
            view.x,
            view.z,
            this.ballPhysics.prevPosition,
            this.ballPhysics.position,
            this.ballPhysics.velocity,
          )
        ) {
          deflectedThisStep = true;
          this.ball.group.position.copy(this.ballPhysics.position);
          this.ballInteraction.triggerSplash(
            this.ballPhysics.position.x,
            this.ballPhysics.position.z,
            ballWaveY,
            0.78,
          );
          this.soundEngine.playSplash(0.88);
          break;
        }
      }

      // Continuous swept 3D goal-line crossing validation (strictly live play & undeflected)
      const allowGoalCheck = !isPaused && !deflectedThisStep && this.matchFlow.isLivePlay();
      const goalEvent = this.goalDetector.checkCrossing(
        this.ballPhysics.prevPosition,
        this.ballPhysics.position,
        allowGoalCheck,
      );
      if (goalEvent) {
        const scorerLabel =
          this.lastShotTeam === goalEvent.scoringTeam && this.lastShotLabel
            ? this.lastShotLabel
            : TEAM_DISPLAY_NAMES[goalEvent.scoringTeam];
        this.matchFlow.triggerGoal(goalEvent.scoringTeam, scorerLabel);
        this.reportMatchStatusIfChanged();
      }
    }

    this.ballInteraction.update(
      this.ballPhysics.getSnapshot(),
      isHeld,
      ballWaveY,
      elapsedSeconds,
      simDt,
    );

    const postCollisionSnap = this.getActiveHumanSnapshot();
    this.waterSurface.setPlayerWake(
      postCollisionSnap.x,
      postCollisionSnap.z,
      postCollisionSnap.vx,
      postCollisionSnap.vz,
      postCollisionSnap.disturbance,
    );

    // Sync live stadium scoreboard canvas texture at <= 1Hz on clock/score/status changes (matches HUD ceil rounding)
    const sbClock = Math.max(0, Math.ceil(this.latestMatchSnap.clockSeconds));
    const sbStatus =
      this.latestMatchSnap.state === 'MATCH_ENDED'
        ? 'FULL TIME'
        : this.latestMatchSnap.goalBannerActive
          ? 'GOAL!'
          : 'B&B WATERPOLO';
    if (
      this.latestMatchSnap.scoreHome !== this.lastSbHome ||
      this.latestMatchSnap.scoreAway !== this.lastSbAway ||
      this.latestMatchSnap.period !== this.lastSbPeriod ||
      sbClock !== this.lastSbClockSec ||
      sbStatus !== this.lastSbStatus
    ) {
      this.lastSbHome = this.latestMatchSnap.scoreHome;
      this.lastSbAway = this.latestMatchSnap.scoreAway;
      this.lastSbPeriod = this.latestMatchSnap.period;
      this.lastSbClockSec = sbClock;
      this.lastSbStatus = sbStatus;
      drawScoreboardTexture(
        this.scoreboardCtx,
        this.scoreboardMap,
        this.lastSbHome,
        this.lastSbAway,
        this.lastSbPeriod,
        sbClock,
        sbStatus,
      );
    }

    // Distance-based Character LOD (micro facial & articulated hand details toggle)
    if (cameraPosition) {
      const q = this.currentQuality;
      const lodRadiusSq = q === 'low' ? 0 : q === 'medium' ? 144 : q === 'high' ? 400 : 1225;
      const cx = cameraPosition.x;
      const cz = cameraPosition.z;
      const pDx = postUpdateP7.x - cx;
      const pDz = postUpdateP7.z - cz;
      this.player.setDetailLOD(pDx * pDx + pDz * pDz <= lodRadiusSq);
      for (let i = 0; i < this.aiPlayers.length; i++) {
        const ai = this.aiPlayers[i];
        const v = ai.syncAgentView();
        const dx = v.x - cx;
        const dz = v.z - cz;
        ai.setDetailLOD(dx * dx + dz * dz <= lodRadiusSq);
      }
    }

    this.reportBallStatusIfChanged();
    this.reportMatchStatusIfChanged();
    return postCollisionSnap;
  }

  public dispose(): void {
    this.soundEngine.dispose();
    this.waterSurface.dispose();
    this.player.dispose();
  }
}


