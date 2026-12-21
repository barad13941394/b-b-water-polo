import * as THREE from 'three';
import { ARENA_CONFIG } from '../config/ArenaConfig';
import type { ResourceRegistry } from '../core/ResourceRegistry';

interface ArticulatedOfficial {
  root: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  leftShoulder: THREE.Group;
  rightShoulder: THREE.Group;
  leftHip: THREE.Group;
  rightHip: THREE.Group;
  startX: number;
  startZ: number;
  targetX: number;
  targetZ: number;
  idleYaw: number;
  phaseOffset: number;
}

function buildOfficialFigure(
  name: string,
  registry: ResourceRegistry,
  jacketColor: number,
  accentColor: number,
  pantsColor: number,
  shoeColor: number,
  skinColor: number,
  hairColor: number,
  prop: 'clipboard_blue' | 'clipboard_red' | 'whistle',
): ArticulatedOfficial {
  const trackG = <T extends THREE.BufferGeometry>(g: T): T => registry.trackGeometry(g);
  const trackM = <T extends THREE.Material>(m: T): T => registry.trackMaterial(m);

  const jacketMat = trackM(new THREE.MeshStandardMaterial({ color: jacketColor, roughness: 0.72, metalness: 0.04 }));
  const accentMat = trackM(new THREE.MeshStandardMaterial({ color: accentColor, roughness: 0.56, metalness: 0.08 }));
  const pantsMat = trackM(new THREE.MeshStandardMaterial({ color: pantsColor, roughness: 0.8, metalness: 0.02 }));
  const shoeMat = trackM(new THREE.MeshStandardMaterial({ color: shoeColor, roughness: 0.55, metalness: 0.08 }));
  const skinMat = trackM(new THREE.MeshStandardMaterial({ color: skinColor, roughness: 0.58, metalness: 0.02 }));
  const hairMat = trackM(new THREE.MeshStandardMaterial({ color: hairColor, roughness: 0.84, metalness: 0.02 }));
  const metalMat = trackM(new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.2, metalness: 0.92 }));

  const root = new THREE.Group();
  root.name = name;

  // Legs (origin at floor y = 0 so figures stand flush on pool deck)
  const thighGeo = trackG(new THREE.CapsuleGeometry(0.082, 0.34, 6, 10));
  const calfGeo = trackG(new THREE.CapsuleGeometry(0.068, 0.34, 6, 10));
  const shoeGeo = trackG(new THREE.BoxGeometry(0.11, 0.08, 0.24));

  const buildLeg = (side: -1 | 1): THREE.Group => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.115, 0.92, 0);

    const thigh = new THREE.Mesh(thighGeo, pantsMat);
    thigh.position.set(0, -0.22, 0);
    thigh.castShadow = true;
    hip.add(thigh);

    const calf = new THREE.Mesh(calfGeo, pantsMat);
    calf.position.set(0, -0.62, 0);
    calf.castShadow = true;
    hip.add(calf);

    const shoe = new THREE.Mesh(shoeGeo, shoeMat);
    shoe.position.set(0, -0.86, 0.055);
    shoe.castShadow = true;
    hip.add(shoe);

    return hip;
  };

  const leftHip = buildLeg(1);
  const rightHip = buildLeg(-1);
  root.add(leftHip, rightHip);

  // Pelvis / Torso
  const torso = new THREE.Group();
  torso.position.set(0, 0.94, 0);
  root.add(torso);

  const pelvis = new THREE.Mesh(trackG(new THREE.BoxGeometry(0.34, 0.16, 0.21)), pantsMat);
  pelvis.position.set(0, 0.02, 0);
  pelvis.castShadow = true;
  torso.add(pelvis);

  const chest = new THREE.Mesh(trackG(new THREE.BoxGeometry(0.41, 0.48, 0.24)), jacketMat);
  chest.position.set(0, 0.34, 0);
  chest.castShadow = true;
  chest.receiveShadow = true;
  torso.add(chest);

  // Championship sporty chest stripe / shoulder trim
  const stripe = new THREE.Mesh(trackG(new THREE.BoxGeometry(0.425, 0.08, 0.25)), accentMat);
  stripe.position.set(0, 0.42, 0);
  torso.add(stripe);

  const collar = new THREE.Mesh(trackG(new THREE.CylinderGeometry(0.085, 0.11, 0.08, 12)), accentMat);
  collar.position.set(0, 0.61, 0);
  torso.add(collar);

  // Neck + Head + Hair
  const head = new THREE.Group();
  head.position.set(0, 0.68, 0);
  torso.add(head);

  const neck = new THREE.Mesh(trackG(new THREE.CylinderGeometry(0.058, 0.068, 0.09, 10)), skinMat);
  neck.position.set(0, -0.02, 0);
  head.add(neck);

  const skull = new THREE.Mesh(trackG(new THREE.SphereGeometry(0.118, 14, 12)), skinMat);
  skull.scale.set(0.92, 1.06, 0.98);
  skull.position.set(0, 0.11, 0.005);
  skull.castShadow = true;
  head.add(skull);

  const hair = new THREE.Mesh(trackG(new THREE.SphereGeometry(0.122, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.58)), hairMat);
  hair.scale.set(0.94, 1.02, 1.02);
  hair.position.set(0, 0.12, -0.01);
  head.add(hair);

  // Arms
  const upperArmGeo = trackG(new THREE.CapsuleGeometry(0.058, 0.22, 6, 8));
  const forearmGeo = trackG(new THREE.CapsuleGeometry(0.048, 0.22, 6, 8));
  const handGeo = trackG(new THREE.SphereGeometry(0.048, 8, 8));

  const buildArm = (side: -1 | 1): THREE.Group => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.26, 0.51, 0);

    const upper = new THREE.Mesh(upperArmGeo, jacketMat);
    upper.position.set(0, -0.15, 0);
    upper.castShadow = true;
    shoulder.add(upper);

    const forearm = new THREE.Mesh(forearmGeo, prop === 'whistle' ? skinMat : jacketMat);
    forearm.position.set(0, -0.4, 0.02);
    forearm.castShadow = true;
    shoulder.add(forearm);

    const hand = new THREE.Mesh(handGeo, skinMat);
    hand.position.set(0, -0.56, 0.03);
    shoulder.add(hand);

    return shoulder;
  };

  const leftShoulder = buildArm(1);
  const rightShoulder = buildArm(-1);
  torso.add(leftShoulder, rightShoulder);

  // Props (coaches carry clipboard; referee wears metallic whistle on lanyard)
  if (prop === 'clipboard_blue' || prop === 'clipboard_red') {
    const boardColor = prop === 'clipboard_blue' ? 0x0284c7 : 0xdc2626;
    const boardMat = trackM(new THREE.MeshStandardMaterial({ color: boardColor, roughness: 0.45, metalness: 0.1 }));
    const paperMat = trackM(new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.9, metalness: 0 }));

    const board = new THREE.Mesh(trackG(new THREE.BoxGeometry(0.22, 0.02, 0.3)), boardMat);
    board.position.set(0, -0.54, 0.14);
    board.rotation.x = 0.25;
    leftShoulder.add(board);

    const paper = new THREE.Mesh(trackG(new THREE.PlaneGeometry(0.18, 0.25)), paperMat);
    paper.rotation.x = -Math.PI / 2 + 0.25;
    paper.position.set(0, -0.525, 0.14);
    leftShoulder.add(paper);
  } else {
    // Referee whistle lanyard & metallic body
    const cord = new THREE.Mesh(trackG(new THREE.TorusGeometry(0.11, 0.01, 6, 16)), accentMat);
    cord.rotation.x = Math.PI * 0.32;
    cord.position.set(0, 0.54, 0.09);
    torso.add(cord);

    const whistle = new THREE.Mesh(trackG(new THREE.CylinderGeometry(0.022, 0.022, 0.055, 10)), metalMat);
    whistle.rotation.z = Math.PI / 2;
    whistle.position.set(0, -0.55, 0.06);
    rightShoulder.add(whistle);
  }

  return {
    root,
    torso,
    head,
    leftShoulder,
    rightShoulder,
    leftHip,
    rightHip,
    startX: 0,
    startZ: 0,
    targetX: 0,
    targetZ: 0,
    idleYaw: 0,
    phaseOffset: 0,
  };
}

/**
 * Manages the 3 articulated poolside officials outside the water:
 *   - Home Coach (navy/sky tracksuit walking along North deck to West team bench)
 *   - Away Coach (white/crimson tracksuit walking along North deck to East team bench)
 *   - Referee (white polo/navy trousers walking along South deck to center line, signals start)
 */
export class PoolsideOfficials {
  public readonly group = new THREE.Group();
  private readonly homeCoach: ArticulatedOfficial;
  private readonly awayCoach: ArticulatedOfficial;
  private readonly referee: ArticulatedOfficial;
  private readonly deckY = ARENA_CONFIG.pool.deckElevation;

  constructor(registry: ResourceRegistry) {
    this.group.name = 'PoolsideOfficials';

    // Home Coach (Team A: Navy & Sky Blue)
    this.homeCoach = buildOfficialFigure(
      'HomeCoach',
      registry,
      0x0c2d52,
      0x0ea5e9,
      0x0f172a,
      0xe2e8f0,
      0xd6a382,
      0x292524,
      'clipboard_blue',
    );
    this.homeCoach.startX = -18.2;
    this.homeCoach.startZ = -12.8;
    this.homeCoach.targetX = -8.6;
    this.homeCoach.targetZ = -12.15;
    this.homeCoach.idleYaw = 0; // Facing +Z toward the pool
    this.homeCoach.phaseOffset = 0.0;

    // Away Coach (Team B: White & Crimson)
    this.awayCoach = buildOfficialFigure(
      'AwayCoach',
      registry,
      0xf1f5f9,
      0xdc2626,
      0x1e293b,
      0xf8fafc,
      0xc99170,
      0x3b2a22,
      'clipboard_red',
    );
    this.awayCoach.startX = 18.2;
    this.awayCoach.startZ = -12.8;
    this.awayCoach.targetX = 8.6;
    this.awayCoach.targetZ = -12.15;
    this.awayCoach.idleYaw = 0; // Facing +Z toward the pool
    this.awayCoach.phaseOffset = 1.8;

    // Referee (Championship White Polo & Navy Trousers, South Deck Center)
    this.referee = buildOfficialFigure(
      'MatchReferee',
      registry,
      0xf8fafc,
      0x0f2942,
      0x0f172a,
      0xf8fafc,
      0xd9a888,
      0x1f2937,
      'whistle',
    );
    this.referee.startX = -7.2;
    this.referee.startZ = 11.45;
    this.referee.targetX = 0.0;
    this.referee.targetZ = 11.15;
    this.referee.idleYaw = Math.PI; // Facing -Z straight across center line
    this.referee.phaseOffset = 0.9;

    this.group.add(this.homeCoach.root, this.awayCoach.root, this.referee.root);
    this.resetToEntrances();
  }

  public resetToEntrances(): void {
    for (const o of [this.homeCoach, this.awayCoach, this.referee]) {
      o.root.position.set(o.startX, this.deckY, o.startZ);
      o.root.rotation.y = Math.atan2(o.targetX - o.startX, o.targetZ - o.startZ);
    }
  }

  public getRefereeWorldPosition(out: THREE.Vector3): THREE.Vector3 {
    return out.copy(this.referee.root.position);
  }

  private animateOfficial(
    official: ArticulatedOfficial,
    progress: number,
    elapsedSeconds: number,
    dt: number,
    isReferee: boolean,
    refSignal: 'idle' | 'raise' | 'blow' | 'drop' | 'goal' | 'foul',
  ): void {
    const smoothT = THREE.MathUtils.smoothstep(progress, 0, 1);
    const x = THREE.MathUtils.lerp(official.startX, official.targetX, smoothT);
    const z = THREE.MathUtils.lerp(official.startZ, official.targetZ, smoothT);
    const isWalking = progress > 0.01 && progress < 0.99;

    official.root.position.x = x;
    official.root.position.z = z;

    if (isWalking) {
      const walkYaw = Math.atan2(official.targetX - official.startX, official.targetZ - official.startZ);
      official.root.rotation.y = THREE.MathUtils.damp(official.root.rotation.y, walkYaw, 7.0, dt);

      const stride = elapsedSeconds * 7.2 + official.phaseOffset;
      const swing = Math.sin(stride);
      official.leftHip.rotation.x = swing * 0.44;
      official.rightHip.rotation.x = -swing * 0.44;
      official.leftShoulder.rotation.x = -swing * 0.28;
      official.rightShoulder.rotation.x = swing * 0.34;
      official.root.position.y = this.deckY + Math.abs(Math.sin(stride)) * 0.032;
      official.torso.rotation.y = swing * 0.06;
    } else {
      // Smoothly turn to face the pool once arrived
      official.root.rotation.y = THREE.MathUtils.damp(official.root.rotation.y, official.idleYaw, 5.2, dt);
      official.leftHip.rotation.x = THREE.MathUtils.damp(official.leftHip.rotation.x, 0, 6.0, dt);
      official.rightHip.rotation.x = THREE.MathUtils.damp(official.rightHip.rotation.x, 0, 6.0, dt);
      official.root.position.y = this.deckY;
      official.torso.rotation.y = THREE.MathUtils.damp(
        official.torso.rotation.y,
        Math.sin(elapsedSeconds * 0.9 + official.phaseOffset) * 0.04,
        4.0,
        dt,
      );

      if (isReferee) {
        // Clear official water polo kickoff arm + whistle signal
        let leftArmX = -0.05;
        let rightArmX = -0.05;
        let armSpreadZ = 0;
        if (refSignal === 'raise') {
          leftArmX = -2.65; // Left arm raised high over head before whistle
          rightArmX = -0.65;
        } else if (refSignal === 'blow') {
          leftArmX = -2.75; // Whistle brought close to mouth, left arm high
          rightArmX = -2.05;
        } else if (refSignal === 'drop') {
          leftArmX = -1.1; // Sharp downward sweep signaling official start
          rightArmX = -1.55;
        } else if (refSignal === 'goal') {
          leftArmX = -2.92; // Both arms raised straight pointing toward center line for GOAL
          rightArmX = -2.92;
          armSpreadZ = 0.16;
        } else if (refSignal === 'foul') {
          // Official foul signal: right hand brings whistle near mouth, left arm points outward horizontally
          leftArmX = -1.52;
          rightArmX = -2.18;
          armSpreadZ = 0.48;
        }
        official.leftShoulder.rotation.x = THREE.MathUtils.damp(official.leftShoulder.rotation.x, leftArmX, 8.5, dt);
        official.rightShoulder.rotation.x = THREE.MathUtils.damp(official.rightShoulder.rotation.x, rightArmX, 8.5, dt);
        official.leftShoulder.rotation.z = THREE.MathUtils.damp(official.leftShoulder.rotation.z, armSpreadZ, 8.0, dt);
        official.rightShoulder.rotation.z = THREE.MathUtils.damp(official.rightShoulder.rotation.z, -armSpreadZ, 8.0, dt);
      } else {
        // Coaches hold clipboards ready and subtly gesture toward the pool
        official.leftShoulder.rotation.x = THREE.MathUtils.damp(official.leftShoulder.rotation.x, -0.52, 5.0, dt);
        official.rightShoulder.rotation.x = THREE.MathUtils.damp(
          official.rightShoulder.rotation.x,
          -0.1 + Math.sin(elapsedSeconds * 1.4 + official.phaseOffset) * 0.08,
          4.0,
          dt,
        );
      }
    }

    official.head.rotation.y = THREE.MathUtils.damp(
      official.head.rotation.y,
      Math.sin(elapsedSeconds * 0.8 + official.phaseOffset) * 0.09,
      3.5,
      dt,
    );
  }

  public update(
    coachesProgress: number,
    refereeProgress: number,
    refSignal: 'idle' | 'raise' | 'blow' | 'drop' | 'goal' | 'foul',
    elapsedSeconds: number,
    dt: number,
  ): void {
    this.animateOfficial(this.homeCoach, coachesProgress, elapsedSeconds, dt, false, 'idle');
    this.animateOfficial(this.awayCoach, coachesProgress, elapsedSeconds, dt, false, 'idle');
    this.animateOfficial(this.referee, refereeProgress, elapsedSeconds, dt, true, refSignal);
  }
}
