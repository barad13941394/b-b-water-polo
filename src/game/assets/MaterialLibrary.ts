import * as THREE from 'three';
import type { ResourceRegistry } from '../core/ResourceRegistry';
import type { ProceduralTextureSet } from './ProceduralTextures';

export interface MaterialLibrary {
  poolFloorTile: THREE.MeshStandardMaterial;
  poolWallTile: THREE.MeshStandardMaterial;
  poolLaneDarkBlue: THREE.MeshStandardMaterial;
  poolDeck: THREE.MeshStandardMaterial;
  poolCoping: THREE.MeshStandardMaterial;
  gutterGrate: THREE.MeshStandardMaterial;
  stainlessSteel: THREE.MeshPhysicalMaterial;
  goalAluminum: THREE.MeshStandardMaterial;
  goalFloatWhite: THREE.MeshStandardMaterial;
  goalFloatRed: THREE.MeshStandardMaterial;
  goalNet: THREE.MeshStandardMaterial;
  arenaConcrete: THREE.MeshStandardMaterial;
  arenaWoodSlat: THREE.MeshStandardMaterial;
  arenaRoofSteel: THREE.MeshStandardMaterial;
  arenaCeilingPanel: THREE.MeshStandardMaterial;
  arenaGlassBalustrade: THREE.MeshPhysicalMaterial;
  seatBase: THREE.MeshStandardMaterial;
  ledFixtureEmissive: THREE.MeshStandardMaterial;
  scoreboardScreen: THREE.MeshStandardMaterial;
  scoreboardFrame: THREE.MeshStandardMaterial;
  ribbonBanner: THREE.MeshStandardMaterial;
  clerestoryGlass: THREE.MeshStandardMaterial;
  ballRubber: THREE.MeshStandardMaterial;
  contactShadow: THREE.MeshBasicMaterial;
  deckConeWhite: THREE.MeshStandardMaterial;
  deckConeRed: THREE.MeshStandardMaterial;
  deckConeYellow: THREE.MeshStandardMaterial;
  deckConeGreen: THREE.MeshStandardMaterial;
  benchBlue: THREE.MeshStandardMaterial;
  benchSlate: THREE.MeshStandardMaterial;
}

export function createMaterialLibrary(
  registry: ResourceRegistry,
  textures: ProceduralTextureSet,
  isSoftwareGl: boolean,
): MaterialLibrary {
  const track = <T extends THREE.Material>(m: T): T => registry.trackMaterial(m);

  // Clone pool wall tile texture with different repeat ratio for vertical walls
  const poolWallMap = registry.trackTexture(textures.poolTileMap.clone());
  poolWallMap.repeat.set(24, 2);
  poolWallMap.needsUpdate = true;

  const poolWallBump = registry.trackTexture(textures.poolTileBump.clone());
  poolWallBump.repeat.set(24, 2);
  poolWallBump.needsUpdate = true;

  return {
    poolFloorTile: track(
      new THREE.MeshStandardMaterial({
        color: 0xd9f4fb,
        map: textures.poolTileMap,
        bumpMap: textures.poolTileBump,
        bumpScale: 0.015,
        roughness: 0.28,
        metalness: 0.04,
      }),
    ),
    poolWallTile: track(
      new THREE.MeshStandardMaterial({
        color: 0xcbeaf6,
        map: poolWallMap,
        bumpMap: poolWallBump,
        bumpScale: 0.012,
        roughness: 0.26,
        metalness: 0.05,
      }),
    ),
    poolLaneDarkBlue: track(
      new THREE.MeshStandardMaterial({
        color: 0x072540,
        roughness: 0.34,
        metalness: 0.02,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
    ),
    poolDeck: track(
      new THREE.MeshStandardMaterial({
        color: 0x9aa8b4,
        map: textures.deckTileMap,
        roughnessMap: textures.deckTileRoughness,
        roughness: 0.72,
        metalness: 0.05,
      }),
    ),
    poolCoping: track(
      new THREE.MeshStandardMaterial({
        color: 0xe6eef4,
        roughness: 0.42,
        metalness: 0.04,
      }),
    ),
    gutterGrate: track(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: textures.gutterGrateMap,
        roughness: 0.56,
        metalness: 0.08,
      }),
    ),
    stainlessSteel: track(
      new THREE.MeshPhysicalMaterial({
        color: 0xd8e1ea,
        metalness: 0.94,
        roughness: 0.18,
        clearcoat: 0.3,
        clearcoatRoughness: 0.18,
        envMapIntensity: 1.35,
      }),
    ),
    goalAluminum: track(
      new THREE.MeshStandardMaterial({
        color: 0xf4f7fa,
        roughness: 0.24,
        metalness: 0.18,
      }),
    ),
    goalFloatWhite: track(
      new THREE.MeshStandardMaterial({
        color: 0xf1f5f9,
        roughness: 0.68,
        metalness: 0.02,
      }),
    ),
    goalFloatRed: track(
      new THREE.MeshStandardMaterial({
        color: 0xdc2626,
        roughness: 0.58,
        metalness: 0.04,
      }),
    ),
    goalNet: track(
      new THREE.MeshStandardMaterial({
        color: 0xf8fafc,
        map: textures.goalNetMap,
        alphaMap: null,
        transparent: true,
        alphaTest: 0.22,
        opacity: 0.92,
        side: THREE.DoubleSide,
        roughness: 0.85,
        metalness: 0.0,
      }),
    ),
    arenaConcrete: track(
      new THREE.MeshStandardMaterial({
        color: 0x334150,
        map: textures.concreteWallMap,
        roughness: 0.88,
        metalness: 0.04,
      }),
    ),
    arenaWoodSlat: track(
      new THREE.MeshStandardMaterial({
        color: 0xd8c3a5,
        map: textures.woodSlatMap,
        bumpMap: textures.woodSlatBump,
        bumpScale: 0.06,
        roughness: 0.62,
        metalness: 0.04,
      }),
    ),
    arenaRoofSteel: track(
      new THREE.MeshStandardMaterial({
        color: 0x1e2c3a,
        roughness: 0.44,
        metalness: 0.72,
        envMapIntensity: 1.0,
      }),
    ),
    arenaCeilingPanel: track(
      new THREE.MeshStandardMaterial({
        color: 0x121d29,
        roughness: 0.92,
        metalness: 0.05,
        side: THREE.BackSide,
      }),
    ),
    arenaGlassBalustrade: track(
      new THREE.MeshPhysicalMaterial({
        color: 0x93c5fd,
        metalness: 0.05,
        roughness: 0.08,
        transparent: true,
        opacity: isSoftwareGl ? 0.34 : 0.28,
        depthWrite: false,
        envMapIntensity: 1.2,
      }),
    ),
    seatBase: track(
      new THREE.MeshStandardMaterial({
        color: 0xffffff, // Tinted per instance via setColorAt
        roughness: 0.62,
        metalness: 0.06,
      }),
    ),
    ledFixtureEmissive: track(
      new THREE.MeshStandardMaterial({
        color: 0xf8fbff,
        emissive: 0xe6f4ff,
        emissiveIntensity: 1.9,
        roughness: 0.2,
        metalness: 0.1,
      }),
    ),
    scoreboardScreen: track(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: textures.scoreboardMap,
        emissiveMap: textures.scoreboardMap,
        emissive: 0xffffff,
        emissiveIntensity: 0.92,
        roughness: 0.22,
        metalness: 0.1,
      }),
    ),
    scoreboardFrame: track(
      new THREE.MeshStandardMaterial({
        color: 0x0e1722,
        roughness: 0.38,
        metalness: 0.78,
      }),
    ),
    ribbonBanner: track(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: textures.ribbonBannerMap,
        emissiveMap: textures.ribbonBannerMap,
        emissive: 0xffffff,
        emissiveIntensity: 0.65,
        roughness: 0.3,
        metalness: 0.15,
      }),
    ),
    clerestoryGlass: track(
      new THREE.MeshStandardMaterial({
        color: 0x7dd3fc,
        emissive: 0x38bdf8,
        emissiveIntensity: 0.38,
        roughness: 0.22,
        metalness: 0.12,
        transparent: true,
        opacity: 0.78,
      }),
    ),
    ballRubber: track(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: textures.ballMap,
        bumpMap: textures.ballBump,
        bumpScale: 0.015,
        roughness: 0.62,
        metalness: 0.04,
      }),
    ),
    contactShadow: track(
      new THREE.MeshBasicMaterial({
        map: textures.contactShadowMap,
        transparent: true,
        depthWrite: false,
        opacity: 0.45,
      }),
    ),
    deckConeWhite: track(
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.42, metalness: 0.04 }),
    ),
    deckConeRed: track(
      new THREE.MeshStandardMaterial({ color: 0xe11d48, roughness: 0.42, metalness: 0.04 }),
    ),
    deckConeYellow: track(
      new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.42, metalness: 0.04 }),
    ),
    deckConeGreen: track(
      new THREE.MeshStandardMaterial({ color: 0x10b981, roughness: 0.42, metalness: 0.04 }),
    ),
    benchBlue: track(
      new THREE.MeshStandardMaterial({ color: 0x0c4a6e, roughness: 0.48, metalness: 0.12 }),
    ),
    benchSlate: track(
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.42, metalness: 0.68 }),
    ),
  };
}
