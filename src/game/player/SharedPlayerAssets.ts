import * as THREE from 'three';
import type { ResourceRegistry } from '../core/ResourceRegistry';
import type { TeamId } from '../ai/TeamTypes';

export interface AthleteAppearanceProfile {
  skinColor: number;
  lipColor: number;
  hairColor: number;
  irisColor: number;
  jawScaleX: number;
  noseScale: number;
  hairStyle: 0 | 1 | 2;
}

const HOME_PROFILES: Record<number, AthleteAppearanceProfile> = {
  1: { skinColor: 0xe3a884, lipColor: 0x9b5a4b, hairColor: 0x241712, irisColor: 0x3b82f6, jawScaleX: 1.04, noseScale: 1.0, hairStyle: 0 },
  2: { skinColor: 0xc6865c, lipColor: 0x85493b, hairColor: 0x1b120e, irisColor: 0x3e2723, jawScaleX: 0.96, noseScale: 0.95, hairStyle: 1 },
  3: { skinColor: 0xedd0b4, lipColor: 0xa66759, hairColor: 0xa47438, irisColor: 0x2563eb, jawScaleX: 1.0, noseScale: 0.98, hairStyle: 2 },
  4: { skinColor: 0x8d5534, lipColor: 0x67392e, hairColor: 0x140f0c, irisColor: 0x2e1f18, jawScaleX: 1.06, noseScale: 1.08, hairStyle: 0 },
  5: { skinColor: 0xd89b72, lipColor: 0x925444, hairColor: 0x5c3a21, irisColor: 0x15803d, jawScaleX: 0.98, noseScale: 1.02, hairStyle: 1 },
  6: { skinColor: 0xb2704a, lipColor: 0x7c4337, hairColor: 0x1f1612, irisColor: 0x78350f, jawScaleX: 1.08, noseScale: 1.06, hairStyle: 2 },
  7: { skinColor: 0xdc9f78, lipColor: 0x975746, hairColor: 0x332016, irisColor: 0x1d4ed8, jawScaleX: 1.02, noseScale: 1.0, hairStyle: 0 },
};

const AWAY_PROFILES: Record<number, AthleteAppearanceProfile> = {
  1: { skinColor: 0xd4966e, lipColor: 0x8e5143, hairColor: 0x4b2f1c, irisColor: 0x475569, jawScaleX: 1.05, noseScale: 1.04, hairStyle: 1 },
  2: { skinColor: 0xf0bfa0, lipColor: 0xab695b, hairColor: 0x8c4a27, irisColor: 0x166534, jawScaleX: 0.95, noseScale: 0.94, hairStyle: 2 },
  3: { skinColor: 0x6b3e26, lipColor: 0x542e25, hairColor: 0x110d0b, irisColor: 0x241712, jawScaleX: 1.04, noseScale: 1.08, hairStyle: 0 },
  4: { skinColor: 0xe0a57e, lipColor: 0x9a594a, hairColor: 0x2c1b13, irisColor: 0x78350f, jawScaleX: 0.99, noseScale: 0.97, hairStyle: 1 },
  5: { skinColor: 0xc28159, lipColor: 0x84483c, hairColor: 0x19120f, irisColor: 0x3e2723, jawScaleX: 1.03, noseScale: 1.03, hairStyle: 2 },
  6: { skinColor: 0xe8b594, lipColor: 0xa26052, hairColor: 0xb88642, irisColor: 0x2563eb, jawScaleX: 1.07, noseScale: 1.05, hairStyle: 0 },
  7: { skinColor: 0xb97852, lipColor: 0x7f4438, hairColor: 0x261812, irisColor: 0x15803d, jawScaleX: 0.97, noseScale: 0.99, hairStyle: 1 },
};

export function getAthleteAppearanceProfile(team: TeamId, capNumber: number): AthleteAppearanceProfile {
  const table = team === 'home' ? HOME_PROFILES : AWAY_PROFILES;
  return table[capNumber] ?? table[7];
}

function createLimbLatheGeometry(
  registry: ResourceRegistry,
  length: number,
  topRadius: number,
  midRadius: number,
  bottomRadius: number,
  midRatio = 0.45,
  radialSegments = 12,
): THREE.BufferGeometry {
  const points = [
    new THREE.Vector2(0.002, 0),
    new THREE.Vector2(topRadius * 0.85, -length * 0.04),
    new THREE.Vector2(topRadius, -length * 0.14),
    new THREE.Vector2(midRadius, -length * midRatio),
    new THREE.Vector2(bottomRadius * 1.05, -length * 0.88),
    new THREE.Vector2(bottomRadius * 0.82, -length * 0.97),
    new THREE.Vector2(0.002, -length),
  ];
  const geo = new THREE.LatheGeometry(points, radialSegments);
  geo.computeVertexNormals();
  return registry.trackGeometry(geo);
}

function createCapTexture(
  registry: ResourceRegistry,
  maxAnisotropy: number,
  team: TeamId,
  capNumber: number,
  isGoalkeeper: boolean,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    let baseColor: string;
    let stripeColor: string;
    let numberFill: string;
    let numberStroke: string;

    if (isGoalkeeper) {
      baseColor = '#b91c1c';
      stripeColor = team === 'home' ? '#38bdf8' : '#facc15';
      numberFill = '#ffffff';
      numberStroke = '#450a0a';
    } else if (team === 'home') {
      baseColor = '#0c4a6e';
      stripeColor = '#f8fafc';
      numberFill = '#ffffff';
      numberStroke = '#051c2c';
    } else {
      baseColor = '#f8fafc';
      stripeColor = '#be123c';
      numberFill = '#0f172a';
      numberStroke = '#f8fafc';
    }

    ctx.fillStyle = baseColor;
    ctx.fillRect(0, 0, 512, 256);

    ctx.fillStyle = stripeColor;
    ctx.fillRect(0, 108, 512, 40);

    // Subtle fabric stitch grid
    ctx.strokeStyle = team === 'away' && !isGoalkeeper ? 'rgba(15,23,42,0.08)' : 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 2;
    for (let x = 0; x < 512; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 256);
      ctx.stroke();
    }

    ctx.font = '800 92px "Barlow Condensed", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = numberFill;
    ctx.strokeStyle = numberStroke;
    ctx.lineWidth = 6;

    const label = String(capNumber);
    for (const nx of [128, 384]) {
      ctx.strokeText(label, nx, 128);
      ctx.fillText(label, nx, 128);
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.needsUpdate = true;
  return registry.trackTexture(texture);
}

function createBriefsTexture(
  registry: ResourceRegistry,
  maxAnisotropy: number,
  team: TeamId,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    if (team === 'home') {
      ctx.fillStyle = '#0b3a5b';
      ctx.fillRect(0, 0, 256, 128);
      ctx.fillStyle = '#061f33';
      ctx.fillRect(0, 0, 256, 16);
      for (const sx of [64, 192]) {
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(sx - 10, 14, 20, 114);
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(sx - 3, 14, 6, 114);
      }
    } else {
      ctx.fillStyle = '#9f1239';
      ctx.fillRect(0, 0, 256, 128);
      ctx.fillStyle = '#4c0519';
      ctx.fillRect(0, 0, 256, 16);
      for (const sx of [64, 192]) {
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(sx - 10, 14, 20, 114);
        ctx.fillStyle = '#fb7185';
        ctx.fillRect(sx - 3, 14, 6, 114);
      }
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.needsUpdate = true;
  return registry.trackTexture(texture);
}

function createSharedFoamRingTexture(registry: ResourceRegistry): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    const half = size * 0.5;
    const grad = ctx.createRadialGradient(half, half, half * 0.42, half, half, half * 0.98);
    grad.addColorStop(0.0, 'rgba(220, 248, 255, 0)');
    grad.addColorStop(0.32, 'rgba(180, 236, 255, 0.14)');
    grad.addColorStop(0.58, 'rgba(240, 252, 255, 0.62)');
    grad.addColorStop(0.76, 'rgba(198, 242, 255, 0.34)');
    grad.addColorStop(1.0, 'rgba(190, 238, 255, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(half, half, half * 0.98, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return registry.trackTexture(tex);
}

function createSharedUnderwaterShadowTexture(registry: ResourceRegistry): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const half = size * 0.5;
    const grad = ctx.createRadialGradient(half, half, 6, half, half, half * 0.92);
    grad.addColorStop(0.0, 'rgba(2, 12, 24, 0.48)');
    grad.addColorStop(0.55, 'rgba(2, 16, 30, 0.22)');
    grad.addColorStop(1.0, 'rgba(2, 16, 30, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return registry.trackTexture(tex);
}

export interface SharedPlayerGeometries {
  pelvis: THREE.BufferGeometry;
  hipCap: THREE.BufferGeometry;
  waist: THREE.BufferGeometry;
  chest: THREE.BufferGeometry;
  pec: THREE.BufferGeometry;
  trap: THREE.BufferGeometry;
  neck: THREE.BufferGeometry;
  head: THREE.BufferGeometry;
  jaw: THREE.BufferGeometry;
  cheek: THREE.BufferGeometry;
  browRidge: THREE.BufferGeometry;
  noseBridge: THREE.BufferGeometry;
  noseTip: THREE.BufferGeometry;
  eyeSclera: THREE.BufferGeometry;
  eyeIris: THREE.BufferGeometry;
  eyePupil: THREE.BufferGeometry;
  eyelidUpper: THREE.BufferGeometry;
  eyelidLower: THREE.BufferGeometry;
  eyebrow: THREE.BufferGeometry;
  oralCavity: THREE.BufferGeometry;
  teethRow: THREE.BufferGeometry;
  upperLip: THREE.BufferGeometry;
  lowerLip: THREE.BufferGeometry;
  hairTuft: THREE.BufferGeometry;
  cap: THREE.BufferGeometry;
  guardOuter: THREE.BufferGeometry;
  guardRing: THREE.BufferGeometry;
  chinStrap: THREE.BufferGeometry;
  deltoid: THREE.BufferGeometry;
  upperArm: THREE.BufferGeometry;
  elbowJoint: THREE.BufferGeometry;
  forearm: THREE.BufferGeometry;
  handPalm: THREE.BufferGeometry;
  handFingers: THREE.BufferGeometry;
  handThumb: THREE.BufferGeometry;
  thigh: THREE.BufferGeometry;
  kneeCap: THREE.BufferGeometry;
  shin: THREE.BufferGeometry;
  foot: THREE.BufferGeometry;
  ripplePlane: THREE.BufferGeometry;
  shadowPlane: THREE.BufferGeometry;
}

/**
 * Shared immutable geometries, textures, and PBR materials reused across all 14 athletes
 * (7 Home vs 7 Away) including sculpted 3D faces, eyes, teeth, articulated hands,
 * and distinct per-player profiles while maintaining lightweight GPU overhead.
 */
export class SharedPlayerAssets {
  public readonly geometries: SharedPlayerGeometries;
  public readonly wetSkinMat: THREE.MeshPhysicalMaterial;
  public readonly scleraMat: THREE.MeshPhysicalMaterial;
  public readonly pupilMat: THREE.MeshPhysicalMaterial;
  public readonly oralCavityMat: THREE.MeshStandardMaterial;
  public readonly teethMat: THREE.MeshPhysicalMaterial;
  public readonly earGuardMat: THREE.MeshStandardMaterial;
  public readonly strapMat: THREE.MeshStandardMaterial;
  public readonly homeBriefsMat: THREE.MeshStandardMaterial;
  public readonly awayBriefsMat: THREE.MeshStandardMaterial;
  public readonly rippleTexture: THREE.CanvasTexture;
  public readonly shadowTexture: THREE.CanvasTexture;
  public readonly floorShadowMat: THREE.MeshBasicMaterial;

  private readonly registry: ResourceRegistry;
  private readonly maxAnisotropy: number;
  private readonly capMaterials = new Map<string, THREE.MeshStandardMaterial>();
  private readonly skinMaterials = new Map<number, THREE.MeshPhysicalMaterial>();
  private readonly lipMaterials = new Map<number, THREE.MeshStandardMaterial>();
  private readonly hairMaterials = new Map<number, THREE.MeshStandardMaterial>();
  private readonly irisMaterials = new Map<number, THREE.MeshPhysicalMaterial>();

  constructor(registry: ResourceRegistry, maxAnisotropy: number) {
    this.registry = registry;
    this.maxAnisotropy = maxAnisotropy;

    const pelvis = registry.trackGeometry(new THREE.CylinderGeometry(0.168, 0.142, 0.21, 14));
    pelvis.scale(1.06, 1.0, 0.74);

    const hipCap = registry.trackGeometry(new THREE.SphereGeometry(0.15, 12, 8));
    hipCap.scale(1.05, 0.52, 0.76);

    const waist = registry.trackGeometry(new THREE.CylinderGeometry(0.188, 0.156, 0.22, 14));
    waist.scale(1.08, 1.0, 0.72);

    const chest = registry.trackGeometry(new THREE.CylinderGeometry(0.236, 0.182, 0.305, 16));
    chest.scale(1.13, 1.0, 0.71);

    const pec = registry.trackGeometry(new THREE.SphereGeometry(0.106, 12, 8));
    pec.scale(1.08, 0.74, 0.56);

    const trap = registry.trackGeometry(new THREE.CylinderGeometry(0.098, 0.228, 0.112, 14));
    trap.scale(1.16, 1.0, 0.68);

    const neck = registry.trackGeometry(new THREE.CylinderGeometry(0.064, 0.08, 0.125, 12));

    // Sculpted 3D Head & Complete 3D Facial Anatomy
    const head = registry.trackGeometry(new THREE.SphereGeometry(0.116, 20, 16));
    head.scale(0.91, 1.11, 0.97);

    const jaw = registry.trackGeometry(new THREE.BoxGeometry(0.096, 0.056, 0.096));
    jaw.translate(0, -0.024, 0.036);

    const cheek = registry.trackGeometry(new THREE.SphereGeometry(0.032, 10, 8));
    cheek.scale(1.0, 0.85, 0.78);

    const browRidge = registry.trackGeometry(new THREE.BoxGeometry(0.102, 0.018, 0.032));

    const noseBridge = registry.trackGeometry(new THREE.BoxGeometry(0.022, 0.044, 0.024));
    const noseTip = registry.trackGeometry(new THREE.SphereGeometry(0.015, 10, 8));
    noseTip.scale(1.05, 0.86, 1.02);

    const eyeSclera = registry.trackGeometry(new THREE.SphereGeometry(0.0145, 12, 10));
    eyeSclera.scale(1.08, 0.92, 0.92);

    const eyeIris = registry.trackGeometry(new THREE.SphereGeometry(0.0086, 10, 8));
    eyeIris.scale(1.0, 1.0, 0.45);

    const eyePupil = registry.trackGeometry(new THREE.SphereGeometry(0.0046, 8, 6));
    eyePupil.scale(1.0, 1.0, 0.42);

    const eyelidUpper = registry.trackGeometry(
      new THREE.SphereGeometry(0.0162, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.52),
    );
    eyelidUpper.scale(1.12, 0.96, 1.0);

    const eyelidLower = registry.trackGeometry(
      new THREE.SphereGeometry(0.0158, 12, 8, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5),
    );
    eyelidLower.scale(1.1, 0.94, 0.98);

    const eyebrow = registry.trackGeometry(new THREE.BoxGeometry(0.034, 0.0075, 0.012));

    const oralCavity = registry.trackGeometry(new THREE.BoxGeometry(0.042, 0.018, 0.026));
    const teethRow = registry.trackGeometry(new THREE.BoxGeometry(0.036, 0.0075, 0.014));

    const upperLip = registry.trackGeometry(new THREE.TorusGeometry(0.021, 0.0052, 6, 10, Math.PI));
    upperLip.rotateX(Math.PI * 0.08);

    const lowerLip = registry.trackGeometry(new THREE.TorusGeometry(0.019, 0.0055, 6, 10, Math.PI));
    lowerLip.rotateZ(Math.PI);

    const hairTuft = registry.trackGeometry(new THREE.SphereGeometry(0.048, 10, 8));
    hairTuft.scale(1.75, 0.36, 0.72);

    const cap = registry.trackGeometry(
      new THREE.SphereGeometry(0.123, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.57),
    );
    cap.scale(0.94, 1.09, 1.01);

    const guardOuter = registry.trackGeometry(new THREE.CylinderGeometry(0.036, 0.036, 0.024, 12));
    guardOuter.rotateZ(Math.PI / 2);

    const guardRing = registry.trackGeometry(new THREE.TorusGeometry(0.025, 0.006, 6, 12));
    guardRing.rotateY(Math.PI / 2);

    const strapCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.105, 0.068, -0.005),
      new THREE.Vector3(-0.072, -0.025, 0.03),
      new THREE.Vector3(0, -0.048, 0.045),
      new THREE.Vector3(0.072, -0.025, 0.03),
      new THREE.Vector3(0.105, 0.068, -0.005),
    ]);
    const chinStrap = registry.trackGeometry(new THREE.TubeGeometry(strapCurve, 12, 0.007, 6, false));

    const deltoid = registry.trackGeometry(new THREE.SphereGeometry(0.08, 12, 8));
    deltoid.scale(1.0, 1.06, 0.96);

    const upperArm = createLimbLatheGeometry(registry, 0.3, 0.063, 0.057, 0.046, 0.42, 12);
    const elbowJoint = registry.trackGeometry(new THREE.SphereGeometry(0.044, 8, 6));
    const forearm = createLimbLatheGeometry(registry, 0.27, 0.048, 0.045, 0.031, 0.3, 12);

    // Articulated Hand (palm + fingers + angled thumb) aligned with handSocket at y=-0.34, z=0.045
    const handPalm = registry.trackGeometry(new THREE.BoxGeometry(0.032, 0.082, 0.068));
    handPalm.translate(0, -0.041, 0.004);

    const handFingers = registry.trackGeometry(new THREE.BoxGeometry(0.026, 0.072, 0.062));
    handFingers.translate(0, -0.112, 0.012);

    const handThumb = registry.trackGeometry(new THREE.CylinderGeometry(0.01, 0.012, 0.056, 6));
    handThumb.translate(0, -0.048, 0.044);
    handThumb.rotateX(0.42);

    const thigh = createLimbLatheGeometry(registry, 0.45, 0.098, 0.088, 0.062, 0.42, 12);
    const kneeCap = registry.trackGeometry(new THREE.SphereGeometry(0.058, 8, 6));
    const shin = createLimbLatheGeometry(registry, 0.42, 0.062, 0.064, 0.038, 0.34, 12);
    const foot = registry.trackGeometry(new THREE.SphereGeometry(0.05, 10, 8));
    foot.scale(0.88, 0.56, 2.38);
    foot.translate(0, -0.026, 0.074);

    const ripplePlane = registry.trackGeometry(new THREE.PlaneGeometry(1, 1));
    const shadowPlane = registry.trackGeometry(new THREE.PlaneGeometry(1.4, 1.4));

    this.geometries = {
      pelvis,
      hipCap,
      waist,
      chest,
      pec,
      trap,
      neck,
      head,
      jaw,
      cheek,
      browRidge,
      noseBridge,
      noseTip,
      eyeSclera,
      eyeIris,
      eyePupil,
      eyelidUpper,
      eyelidLower,
      eyebrow,
      oralCavity,
      teethRow,
      upperLip,
      lowerLip,
      hairTuft,
      cap,
      guardOuter,
      guardRing,
      chinStrap,
      deltoid,
      upperArm,
      elbowJoint,
      forearm,
      handPalm,
      handFingers,
      handThumb,
      thigh,
      kneeCap,
      shin,
      foot,
      ripplePlane,
      shadowPlane,
    };

    this.wetSkinMat = this.getSkinMaterial(0xd89b72);

    this.scleraMat = registry.trackMaterial(
      new THREE.MeshPhysicalMaterial({
        color: 0xfafcff,
        roughness: 0.14,
        metalness: 0.0,
        clearcoat: 0.85,
        clearcoatRoughness: 0.08,
      }),
    );

    this.pupilMat = registry.trackMaterial(
      new THREE.MeshPhysicalMaterial({
        color: 0x090d16,
        roughness: 0.08,
        clearcoat: 0.9,
        clearcoatRoughness: 0.05,
      }),
    );

    this.oralCavityMat = registry.trackMaterial(
      new THREE.MeshStandardMaterial({
        color: 0x3b1219,
        roughness: 0.85,
        metalness: 0.0,
      }),
    );

    this.teethMat = registry.trackMaterial(
      new THREE.MeshPhysicalMaterial({
        color: 0xf6f3ea,
        roughness: 0.22,
        clearcoat: 0.45,
      }),
    );

    this.earGuardMat = registry.trackMaterial(
      new THREE.MeshStandardMaterial({
        color: 0x0f172a,
        roughness: 0.38,
        metalness: 0.2,
      }),
    );

    this.strapMat = registry.trackMaterial(
      new THREE.MeshStandardMaterial({
        color: 0xf8fafc,
        roughness: 0.65,
        metalness: 0.04,
      }),
    );

    this.homeBriefsMat = registry.trackMaterial(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: createBriefsTexture(registry, maxAnisotropy, 'home'),
        roughness: 0.72,
        metalness: 0.05,
      }),
    );

    this.awayBriefsMat = registry.trackMaterial(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: createBriefsTexture(registry, maxAnisotropy, 'away'),
        roughness: 0.72,
        metalness: 0.05,
      }),
    );

    this.rippleTexture = createSharedFoamRingTexture(registry);
    this.shadowTexture = createSharedUnderwaterShadowTexture(registry);

    this.floorShadowMat = registry.trackMaterial(
      new THREE.MeshBasicMaterial({
        map: this.shadowTexture,
        transparent: true,
        depthWrite: false,
        opacity: 0.46,
      }),
    );
  }

  public getSkinMaterial(skinHex: number): THREE.MeshPhysicalMaterial {
    const existing = this.skinMaterials.get(skinHex);
    if (existing) return existing;
    const mat = this.registry.trackMaterial(
      new THREE.MeshPhysicalMaterial({
        color: skinHex,
        roughness: 0.4,
        metalness: 0.02,
        clearcoat: 0.44,
        clearcoatRoughness: 0.26,
        envMapIntensity: 0.92,
      }),
    );
    this.skinMaterials.set(skinHex, mat);
    return mat;
  }

  public getLipMaterial(lipHex: number): THREE.MeshStandardMaterial {
    const existing = this.lipMaterials.get(lipHex);
    if (existing) return existing;
    const mat = this.registry.trackMaterial(
      new THREE.MeshStandardMaterial({
        color: lipHex,
        roughness: 0.45,
        metalness: 0.02,
      }),
    );
    this.lipMaterials.set(lipHex, mat);
    return mat;
  }

  public getHairMaterial(hairHex: number): THREE.MeshStandardMaterial {
    const existing = this.hairMaterials.get(hairHex);
    if (existing) return existing;
    const mat = this.registry.trackMaterial(
      new THREE.MeshStandardMaterial({
        color: hairHex,
        roughness: 0.68,
        metalness: 0.05,
      }),
    );
    this.hairMaterials.set(hairHex, mat);
    return mat;
  }

  public getIrisMaterial(irisHex: number): THREE.MeshPhysicalMaterial {
    const existing = this.irisMaterials.get(irisHex);
    if (existing) return existing;
    const mat = this.registry.trackMaterial(
      new THREE.MeshPhysicalMaterial({
        color: irisHex,
        roughness: 0.16,
        clearcoat: 0.85,
        clearcoatRoughness: 0.08,
      }),
    );
    this.irisMaterials.set(irisHex, mat);
    return mat;
  }

  public getBriefsMaterial(team: TeamId): THREE.MeshStandardMaterial {
    return team === 'home' ? this.homeBriefsMat : this.awayBriefsMat;
  }

  public getCapMaterial(team: TeamId, capNumber: number, isGoalkeeper: boolean): THREE.MeshStandardMaterial {
    const key = `${team}_${capNumber}_${isGoalkeeper ? 'gk' : 'f'}`;
    const existing = this.capMaterials.get(key);
    if (existing) return existing;

    const map = createCapTexture(this.registry, this.maxAnisotropy, team, capNumber, isGoalkeeper);
    const mat = this.registry.trackMaterial(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map,
        roughness: 0.54,
        metalness: 0.06,
      }),
    );
    this.capMaterials.set(key, mat);
    return mat;
  }
}
