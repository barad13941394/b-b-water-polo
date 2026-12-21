import * as THREE from 'three';
import type { ResourceRegistry } from '../core/ResourceRegistry';
import type { TeamId } from '../ai/TeamTypes';
import { getAthleteAppearanceProfile, SharedPlayerAssets } from './SharedPlayerAssets';

export interface PlayerFaceJoints {
  leftEyeGaze: THREE.Group;
  rightEyeGaze: THREE.Group;
  leftEyelidUpper: THREE.Group;
  rightEyelidUpper: THREE.Group;
  leftEyelidLower: THREE.Group;
  rightEyelidLower: THREE.Group;
  leftEyebrow: THREE.Group;
  rightEyebrow: THREE.Group;
  jawPivot: THREE.Group;
  upperLip: THREE.Mesh;
}

export interface PlayerRigJoints {
  root: THREE.Group;
  hips: THREE.Group;
  spine: THREE.Group;
  chest: THREE.Group;
  neck: THREE.Group;
  head: THREE.Group;
  face: PlayerFaceJoints;
  leftShoulder: THREE.Group;
  leftElbow: THREE.Group;
  rightShoulder: THREE.Group;
  rightElbow: THREE.Group;
  rightHandSocket: THREE.Group;
  leftHip: THREE.Group;
  leftKnee: THREE.Group;
  leftAnkle: THREE.Group;
  rightHip: THREE.Group;
  rightKnee: THREE.Group;
  rightAnkle: THREE.Group;
}

export interface PlayerModelInstance {
  group: THREE.Group;
  joints: PlayerRigJoints;
  setDetailLOD: (highDetail: boolean) => void;
}

export interface PlayerModelOptions {
  sharedAssets?: SharedPlayerAssets;
  team?: TeamId;
  capNumber?: number;
  isGoalkeeper?: boolean;
  label?: string;
}

/**
 * Builds a modular, skeleton-ready procedural 3D male water polo athlete (~1.92m tall)
 * with complete 3D facial anatomy (eyes, blinking lids, brows, jaw, teeth, lips, hair),
 * articulated hands, 14-player distinct visual identity, and O(1) distance LOD switching.
 * Local coordinate convention:
 *   +Z = facing forward
 *   +Y = up (origin sits at chest/shoulder waterline reference when upright; hips ~ -0.34m)
 *   +X = athlete's left side, -X = athlete's right side
 */
export function createPlayerModel(
  registry: ResourceRegistry,
  maxAnisotropy: number,
  options: PlayerModelOptions = {},
): PlayerModelInstance {
  const assets = options.sharedAssets ?? new SharedPlayerAssets(registry, maxAnisotropy);
  const team = options.team ?? 'home';
  const capNumber = options.capNumber ?? 7;
  const isGoalkeeper = options.isGoalkeeper ?? false;
  const profile = getAthleteAppearanceProfile(team, capNumber);
  const g = assets.geometries;

  const root = new THREE.Group();
  root.name = options.label ?? `WaterPoloAthlete_${team}_${capNumber}`;

  const skinMat = assets.getSkinMaterial(profile.skinColor);
  const lipMat = assets.getLipMaterial(profile.lipColor);
  const hairMat = assets.getHairMaterial(profile.hairColor);
  const irisMat = assets.getIrisMaterial(profile.irisColor);
  const swimsuitMat = assets.getBriefsMaterial(team);
  const capMat = assets.getCapMaterial(team, capNumber, isGoalkeeper);
  const earGuardMat = assets.earGuardMat;
  const strapMat = assets.strapMat;

  const detailNodes: THREE.Object3D[] = [];

  // ---------------------------------------------------------------------------
  // HIPS / PELVIS
  // ---------------------------------------------------------------------------
  const hips = new THREE.Group();
  hips.name = 'Hips';
  hips.position.set(0, -0.34, 0);
  root.add(hips);

  const pelvisMesh = new THREE.Mesh(g.pelvis, swimsuitMat);
  pelvisMesh.position.set(0, 0.02, 0);
  pelvisMesh.castShadow = true;
  pelvisMesh.receiveShadow = true;
  hips.add(pelvisMesh);

  const hipCap = new THREE.Mesh(g.hipCap, swimsuitMat);
  hipCap.position.set(0, -0.06, -0.01);
  hips.add(hipCap);

  // ---------------------------------------------------------------------------
  // SPINE / ABDOMEN
  // ---------------------------------------------------------------------------
  const spine = new THREE.Group();
  spine.name = 'Spine';
  spine.position.set(0, 0.12, 0);
  hips.add(spine);

  const waistMesh = new THREE.Mesh(g.waist, skinMat);
  waistMesh.position.set(0, 0.11, 0);
  waistMesh.castShadow = true;
  waistMesh.receiveShadow = true;
  spine.add(waistMesh);

  // ---------------------------------------------------------------------------
  // CHEST / RIBCAGE
  // ---------------------------------------------------------------------------
  const chest = new THREE.Group();
  chest.name = 'Chest';
  chest.position.set(0, 0.22, 0);
  spine.add(chest);

  const chestMesh = new THREE.Mesh(g.chest, skinMat);
  chestMesh.position.set(0, 0.14, 0);
  chestMesh.castShadow = true;
  chestMesh.receiveShadow = true;
  chest.add(chestMesh);

  for (const side of [-1, 1]) {
    const pec = new THREE.Mesh(g.pec, skinMat);
    pec.position.set(side * 0.106, 0.19, 0.088);
    pec.rotation.y = side * 0.18;
    chest.add(pec);
  }

  const trapMesh = new THREE.Mesh(g.trap, skinMat);
  trapMesh.position.set(0, 0.3, -0.01);
  trapMesh.castShadow = true;
  chest.add(trapMesh);

  // ---------------------------------------------------------------------------
  // NECK, HEAD, COMPLETE 3D FACE, HAIR & OFFICIAL WATER POLO CAP
  // ---------------------------------------------------------------------------
  const neck = new THREE.Group();
  neck.name = 'Neck';
  neck.position.set(0, 0.33, 0.01);
  chest.add(neck);

  const neckMesh = new THREE.Mesh(g.neck, skinMat);
  neckMesh.position.set(0, 0.04, 0);
  neckMesh.castShadow = true;
  neck.add(neckMesh);

  const head = new THREE.Group();
  head.name = 'Head';
  head.position.set(0, 0.13, 0.01);
  neck.add(head);

  const cranium = new THREE.Mesh(g.head, skinMat);
  cranium.position.set(0, 0.094, 0);
  cranium.castShadow = true;
  head.add(cranium);

  // Cheekbones & brow ridge give clear masculine 3D silhouette
  for (const side of [-1, 1]) {
    const cheek = new THREE.Mesh(g.cheek, skinMat);
    cheek.position.set(side * 0.048, 0.072, 0.078);
    head.add(cheek);
  }

  const browMesh = new THREE.Mesh(g.browRidge, skinMat);
  browMesh.position.set(0, 0.114, 0.094);
  head.add(browMesh);

  // 3D Nose (bridge + tip scaled subtly per athlete profile)
  const noseGroup = new THREE.Group();
  noseGroup.position.set(0, 0.088, 0.102);
  noseGroup.scale.setScalar(profile.noseScale);
  const noseBridge = new THREE.Mesh(g.noseBridge, skinMat);
  noseBridge.rotation.x = -0.26;
  noseBridge.position.set(0, 0.008, 0.006);
  const noseTip = new THREE.Mesh(g.noseTip, skinMat);
  noseTip.position.set(0, -0.01, 0.016);
  noseGroup.add(noseBridge, noseTip);
  head.add(noseGroup);

  // 3D Eyes + Iris + Pupil + Animated Upper/Lower Eyelids + Eyebrows
  const createEyeRig = (side: -1 | 1) => {
    const eyeSocket = new THREE.Group();
    eyeSocket.position.set(side * 0.036, 0.104, 0.092);

    const sclera = new THREE.Mesh(g.eyeSclera, assets.scleraMat);
    eyeSocket.add(sclera);

    const gaze = new THREE.Group();
    eyeSocket.add(gaze);

    const iris = new THREE.Mesh(g.eyeIris, irisMat);
    iris.position.set(0, 0, 0.0115);
    const pupil = new THREE.Mesh(g.eyePupil, assets.pupilMat);
    pupil.position.set(0, 0, 0.014);
    gaze.add(iris, pupil);
    detailNodes.push(iris, pupil);

    const upperLidPivot = new THREE.Group();
    const upperLidMesh = new THREE.Mesh(g.eyelidUpper, skinMat);
    upperLidPivot.add(upperLidMesh);
    upperLidPivot.rotation.x = -0.78; // Open eyelid baseline
    eyeSocket.add(upperLidPivot);

    const lowerLidPivot = new THREE.Group();
    const lowerLidMesh = new THREE.Mesh(g.eyelidLower, skinMat);
    lowerLidPivot.add(lowerLidMesh);
    lowerLidPivot.rotation.x = 0.52;
    eyeSocket.add(lowerLidPivot);
    detailNodes.push(lowerLidMesh);

    const eyebrowPivot = new THREE.Group();
    eyebrowPivot.position.set(side * 0.036, 0.125, 0.101);
    const eyebrowMesh = new THREE.Mesh(g.eyebrow, hairMat);
    eyebrowMesh.rotation.z = side * -0.08;
    eyebrowPivot.add(eyebrowMesh);

    head.add(eyeSocket, eyebrowPivot);
    return { gaze, upperLidPivot, lowerLidPivot, eyebrowPivot };
  };

  const leftEye = createEyeRig(1);
  const rightEye = createEyeRig(-1);

  // 3D Mouth: oral recess + upper teeth/lip + hinged lower jaw with lower teeth/lip & chin
  const oralCavity = new THREE.Mesh(g.oralCavity, assets.oralCavityMat);
  oralCavity.position.set(0, 0.044, 0.084);
  head.add(oralCavity);
  detailNodes.push(oralCavity);

  const upperTeeth = new THREE.Mesh(g.teethRow, assets.teethMat);
  upperTeeth.position.set(0, 0.049, 0.095);
  head.add(upperTeeth);
  detailNodes.push(upperTeeth);

  const upperLip = new THREE.Mesh(g.upperLip, lipMat);
  upperLip.position.set(0, 0.045, 0.098);
  head.add(upperLip);

  const jawPivot = new THREE.Group();
  jawPivot.name = 'JawPivot';
  jawPivot.position.set(0, 0.045, 0.056);
  head.add(jawPivot);

  const lowerJawMesh = new THREE.Mesh(g.jaw, skinMat);
  lowerJawMesh.scale.set(profile.jawScaleX, 1.0, 1.0);
  lowerJawMesh.castShadow = true;
  jawPivot.add(lowerJawMesh);

  const lowerTeeth = new THREE.Mesh(g.teethRow, assets.teethMat);
  lowerTeeth.position.set(0, -0.006, 0.037);
  jawPivot.add(lowerTeeth);
  detailNodes.push(lowerTeeth);

  const lowerLip = new THREE.Mesh(g.lowerLip, lipMat);
  lowerLip.position.set(0, 0.001, 0.042);
  jawPivot.add(lowerLip);

  // Visible hair fringe peeking naturally beneath cap rim (varied by athlete profile)
  const hairFront = new THREE.Mesh(g.hairTuft, hairMat);
  hairFront.position.set(
    profile.hairStyle === 1 ? 0.014 : profile.hairStyle === 2 ? -0.012 : 0,
    0.142,
    0.072,
  );
  hairFront.rotation.x = 0.28;
  hairFront.rotation.z = profile.hairStyle === 1 ? -0.14 : profile.hairStyle === 2 ? 0.14 : 0;
  head.add(hairFront);

  // Championship Water Polo Cap + Ear Guards + Chin Strap
  const capMesh = new THREE.Mesh(g.cap, capMat);
  capMesh.position.set(0, 0.098, -0.008);
  capMesh.rotation.x = -0.14;
  capMesh.castShadow = true;
  head.add(capMesh);

  for (const side of [-1, 1]) {
    const guard = new THREE.Mesh(g.guardOuter, earGuardMat);
    guard.position.set(side * 0.112, 0.082, -0.005);
    const ring = new THREE.Mesh(g.guardRing, strapMat);
    ring.position.set(side * 0.122, 0.082, -0.005);
    head.add(guard, ring);
    detailNodes.push(ring);
  }

  const chinStrap = new THREE.Mesh(g.chinStrap, strapMat);
  head.add(chinStrap);

  // ---------------------------------------------------------------------------
  // ARMS & ARTICULATED HANDS
  // ---------------------------------------------------------------------------
  const createArm = (
    side: -1 | 1,
    label: string,
  ): { shoulder: THREE.Group; elbow: THREE.Group; handSocket: THREE.Group } => {
    const shoulder = new THREE.Group();
    shoulder.name = `${label}Shoulder`;
    shoulder.position.set(side * 0.265, 0.255, 0);
    chest.add(shoulder);

    const deltoid = new THREE.Mesh(g.deltoid, skinMat);
    deltoid.position.set(0, -0.01, 0);
    deltoid.castShadow = true;
    shoulder.add(deltoid);

    const upperArm = new THREE.Mesh(g.upperArm, skinMat);
    upperArm.castShadow = true;
    shoulder.add(upperArm);

    const elbow = new THREE.Group();
    elbow.name = `${label}Elbow`;
    elbow.position.set(0, -0.295, 0);
    shoulder.add(elbow);

    const elbowCap = new THREE.Mesh(g.elbowJoint, skinMat);
    elbow.add(elbowCap);

    const forearm = new THREE.Mesh(g.forearm, skinMat);
    forearm.castShadow = true;
    elbow.add(forearm);

    const handGroup = new THREE.Group();
    handGroup.position.set(0, -0.265, 0);

    const palm = new THREE.Mesh(g.handPalm, skinMat);
    palm.castShadow = true;
    const fingers = new THREE.Mesh(g.handFingers, skinMat);
    fingers.rotation.x = 0.14;
    fingers.castShadow = true;
    const thumb = new THREE.Mesh(g.handThumb, skinMat);
    thumb.position.set(side * -0.008, 0, 0);
    thumb.rotation.z = side * -0.28;
    handGroup.add(palm, fingers, thumb);
    detailNodes.push(fingers, thumb);
    elbow.add(handGroup);

    const handSocket = new THREE.Group();
    handSocket.name = `${label}HandSocket`;
    handSocket.position.set(0, -0.34, 0.045);
    elbow.add(handSocket);

    return { shoulder, elbow, handSocket };
  };

  const leftArm = createArm(1, 'Left');
  const rightArm = createArm(-1, 'Right');

  // ---------------------------------------------------------------------------
  // LEGS
  // ---------------------------------------------------------------------------
  const createLeg = (
    side: -1 | 1,
    label: string,
  ): { hip: THREE.Group; knee: THREE.Group; ankle: THREE.Group } => {
    const hip = new THREE.Group();
    hip.name = `${label}Hip`;
    hip.position.set(side * 0.105, -0.06, 0);
    hips.add(hip);

    const thigh = new THREE.Mesh(g.thigh, skinMat);
    thigh.castShadow = true;
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.name = `${label}Knee`;
    knee.position.set(0, -0.44, 0);
    hip.add(knee);

    const kneeCap = new THREE.Mesh(g.kneeCap, skinMat);
    knee.add(kneeCap);

    const shin = new THREE.Mesh(g.shin, skinMat);
    shin.castShadow = true;
    knee.add(shin);

    const ankle = new THREE.Group();
    ankle.name = `${label}Ankle`;
    ankle.position.set(0, -0.415, 0);
    knee.add(ankle);

    const foot = new THREE.Mesh(g.foot, skinMat);
    foot.castShadow = true;
    ankle.add(foot);

    return { hip, knee, ankle };
  };

  const leftLeg = createLeg(1, 'Left');
  const rightLeg = createLeg(-1, 'Right');

  let currentHighDetail = true;
  const setDetailLOD = (highDetail: boolean): void => {
    if (currentHighDetail === highDetail) return;
    currentHighDetail = highDetail;
    for (let i = 0; i < detailNodes.length; i++) {
      detailNodes[i].visible = highDetail;
    }
  };

  return {
    group: root,
    setDetailLOD,
    joints: {
      root,
      hips,
      spine,
      chest,
      neck,
      head,
      face: {
        leftEyeGaze: leftEye.gaze,
        rightEyeGaze: rightEye.gaze,
        leftEyelidUpper: leftEye.upperLidPivot,
        rightEyelidUpper: rightEye.upperLidPivot,
        leftEyelidLower: leftEye.lowerLidPivot,
        rightEyelidLower: rightEye.lowerLidPivot,
        leftEyebrow: leftEye.eyebrowPivot,
        rightEyebrow: rightEye.eyebrowPivot,
        jawPivot,
        upperLip,
      },
      leftShoulder: leftArm.shoulder,
      leftElbow: leftArm.elbow,
      rightShoulder: rightArm.shoulder,
      rightElbow: rightArm.elbow,
      rightHandSocket: rightArm.handSocket,
      leftHip: leftLeg.hip,
      leftKnee: leftLeg.knee,
      leftAnkle: leftLeg.ankle,
      rightHip: rightLeg.hip,
      rightKnee: rightLeg.knee,
      rightAnkle: rightLeg.ankle,
    },
  };
}
