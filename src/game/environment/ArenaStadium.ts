import * as THREE from 'three';
import { ARENA_CONFIG } from '../config/ArenaConfig';
import type { GraphicsQuality } from '../config/SettingsConfig';
import type { MaterialLibrary } from '../assets/MaterialLibrary';
import type { ResourceRegistry } from '../core/ResourceRegistry';

export class ArenaStadium {
  public readonly group = new THREE.Group();
  private crowdMesh: THREE.InstancedMesh | null = null;
  private crowdTotalCount = 0;

  constructor(materials: MaterialLibrary, registry: ResourceRegistry) {
    this.group.name = 'ChampionshipAquaticsStadium';

    this.buildOuterWalls(materials, registry);
    this.buildSpectatorBowls(materials, registry);
    this.buildArchedRoofAndTrusses(materials, registry);
    this.buildOverheadLightingBanks(materials, registry);
    this.buildSuspendedScoreboard(materials, registry);
    this.buildRibbonBoards(materials, registry);
  }

  public setQuality(quality: GraphicsQuality): void {
    if (!this.crowdMesh) return;
    if (quality === 'low') {
      this.crowdMesh.visible = false;
      this.crowdMesh.count = 0;
    } else if (quality === 'medium') {
      this.crowdMesh.visible = true;
      this.crowdMesh.count = Math.floor(this.crowdTotalCount * 0.55);
    } else {
      this.crowdMesh.visible = true;
      this.crowdMesh.count = this.crowdTotalCount;
    }
  }

  private buildOuterWalls(materials: MaterialLibrary, registry: ResourceRegistry): void {
    const { hallLength, hallWidth, eaveHeight } = ARENA_CONFIG.stadium;
    const { deckElevation } = ARENA_CONFIG.pool;
    const wallCenterY = deckElevation + eaveHeight * 0.5;
    const halfL = hallLength * 0.5;
    const halfW = hallWidth * 0.5;

    // Lower concrete perimeter walls (behind seating bowls)
    const longWallGeo = registry.trackGeometry(new THREE.BoxGeometry(hallLength, eaveHeight, 0.6));
    const endWallGeo = registry.trackGeometry(new THREE.BoxGeometry(0.6, eaveHeight, hallWidth));

    const northWall = new THREE.Mesh(longWallGeo, materials.arenaConcrete);
    northWall.position.set(0, wallCenterY, -halfW);
    northWall.receiveShadow = true;

    const southWall = new THREE.Mesh(longWallGeo, materials.arenaConcrete);
    southWall.position.set(0, wallCenterY, halfW);
    southWall.receiveShadow = true;

    const westWall = new THREE.Mesh(endWallGeo, materials.arenaConcrete);
    westWall.position.set(-halfL, wallCenterY, 0);
    westWall.receiveShadow = true;

    const eastWall = new THREE.Mesh(endWallGeo, materials.arenaConcrete);
    eastWall.position.set(halfL, wallCenterY, 0);
    eastWall.receiveShadow = true;
    this.group.add(northWall, southWall, westWall, eastWall);

    // Warm acoustic vertical wood-slat accent bands lining the upper interior walls
    const longSlatGeo = registry.trackGeometry(new THREE.BoxGeometry(hallLength - 1.2, 5.8, 0.25));
    const endSlatGeo = registry.trackGeometry(new THREE.BoxGeometry(0.25, 5.2, hallWidth - 1.2));

    const nSlat = new THREE.Mesh(longSlatGeo, materials.arenaWoodSlat);
    nSlat.position.set(0, deckElevation + 11.4, -halfW + 0.42);
    const sSlat = new THREE.Mesh(longSlatGeo, materials.arenaWoodSlat);
    sSlat.position.set(0, deckElevation + 11.4, halfW - 0.42);
    const wSlat = new THREE.Mesh(endSlatGeo, materials.arenaWoodSlat);
    wSlat.position.set(-halfL + 0.42, deckElevation + 7.2, 0);
    const eSlat = new THREE.Mesh(endSlatGeo, materials.arenaWoodSlat);
    eSlat.position.set(halfL - 0.42, deckElevation + 7.2, 0);
    this.group.add(nSlat, sSlat, wSlat, eSlat);

    // Translucent frosted clerestory daylight bands on East/West gable ends
    const clerestoryGeo = registry.trackGeometry(new THREE.BoxGeometry(0.2, 3.2, hallWidth - 8.0));
    const wGlass = new THREE.Mesh(clerestoryGeo, materials.clerestoryGlass);
    wGlass.position.set(-halfL + 0.45, deckElevation + 12.2, 0);
    const eGlass = new THREE.Mesh(clerestoryGeo, materials.clerestoryGlass);
    eGlass.position.set(halfL - 0.45, deckElevation + 12.2, 0);
    this.group.add(wGlass, eGlass);

    // Architectural concrete vertical pilasters around the perimeter
    const pilasterGeo = registry.trackGeometry(new THREE.BoxGeometry(0.85, eaveHeight, 0.9));
    for (let i = 0; i < 9; i++) {
      const x = -halfL + 4.0 + i * ((hallLength - 8.0) / 8);
      for (const side of [-1, 1]) {
        const pil = new THREE.Mesh(pilasterGeo, materials.arenaRoofSteel);
        pil.position.set(x, wallCenterY, side * (halfW - 0.65));
        this.group.add(pil);
      }
    }
  }

  private buildSpectatorBowls(materials: MaterialLibrary, registry: ResourceRegistry): void {
    const { deckElevation } = ARENA_CONFIG.pool;
    const { tiers, tierRise, tierDepth, hallLength, hallWidth } = ARENA_CONFIG.stadium;
    const startZ = 14.4; // Behind 20m pool deck, benches, and referee walkway
    const bowlSpanX = hallLength - 20.0; // Wide grandstands flanking both long sides

    const seatPositions: { x: number; y: number; z: number; rotY: number }[] = [];

    // Long Grandstands (North -Z, South +Z)
    for (const side of [-1, 1]) {
      const wallBaseY = deckElevation + 0.6;
      const fasciaGeo = registry.trackGeometry(new THREE.BoxGeometry(bowlSpanX, 1.25, 0.35));
      const fascia = new THREE.Mesh(fasciaGeo, materials.arenaConcrete);
      fascia.position.set(0, wallBaseY, side * startZ);
      fascia.receiveShadow = true;
      this.group.add(fascia);

      const glassGeo = registry.trackGeometry(new THREE.BoxGeometry(bowlSpanX, 0.95, 0.06));
      const glass = new THREE.Mesh(glassGeo, materials.arenaGlassBalustrade);
      glass.position.set(0, deckElevation + 1.65, side * startZ);
      glass.renderOrder = 3;
      this.group.add(glass);

      const handrailGeo = registry.trackGeometry(new THREE.BoxGeometry(bowlSpanX, 0.055, 0.09));
      const rail = new THREE.Mesh(handrailGeo, materials.stainlessSteel);
      rail.position.set(0, deckElevation + 2.15, side * startZ);
      this.group.add(rail);

      for (let t = 0; t < tiers; t++) {
        const y = deckElevation + 1.15 + t * tierRise;
        const zAbs = startZ + 0.45 + t * tierDepth;
        const riserGeo = registry.trackGeometry(new THREE.BoxGeometry(bowlSpanX, tierRise, tierDepth));
        const riser = new THREE.Mesh(riserGeo, materials.arenaConcrete);
        riser.position.set(0, y - tierRise * 0.5, side * zAbs);
        riser.receiveShadow = true;
        this.group.add(riser);

        const cols = Math.floor((bowlSpanX - 2.4) / 0.88);
        for (let c = 0; c < cols; c++) {
          const sx = -(bowlSpanX - 2.4) * 0.5 + (c + 0.5) * 0.88;
          if (Math.abs(sx) < 0.7 || Math.abs(Math.abs(sx) - 10.2) < 0.65) continue;
          seatPositions.push({
            x: sx,
            y: y + 0.02,
            z: side * zAbs,
            rotY: side === -1 ? 0 : Math.PI,
          });
        }
      }
    }

    // End stands (West -X, East +X)
    const endStartX = 20.6;
    const endSpanZ = 20.0;
    const endTiers = 6;
    for (const side of [-1, 1]) {
      const fascia = new THREE.Mesh(
        registry.trackGeometry(new THREE.BoxGeometry(0.35, 1.25, endSpanZ)),
        materials.arenaConcrete,
      );
      fascia.position.set(side * endStartX, deckElevation + 0.6, 0);
      this.group.add(fascia);

      const glass = new THREE.Mesh(
        registry.trackGeometry(new THREE.BoxGeometry(0.06, 0.95, endSpanZ)),
        materials.arenaGlassBalustrade,
      );
      glass.position.set(side * endStartX, deckElevation + 1.65, 0);
      glass.renderOrder = 3;
      this.group.add(glass);

      for (let t = 0; t < endTiers; t++) {
        const y = deckElevation + 1.15 + t * tierRise;
        const xAbs = endStartX + 0.45 + t * tierDepth;
        const riser = new THREE.Mesh(
          registry.trackGeometry(new THREE.BoxGeometry(tierDepth, tierRise, endSpanZ)),
          materials.arenaConcrete,
        );
        riser.position.set(side * xAbs, y - tierRise * 0.5, 0);
        riser.receiveShadow = true;
        this.group.add(riser);

        const rows = Math.floor((endSpanZ - 2.0) / 0.92);
        for (let r = 0; r < rows; r++) {
          const sz = -(endSpanZ - 2.0) * 0.5 + (r + 0.5) * 0.92;
          if (Math.abs(sz) < 0.75) continue;
          seatPositions.push({
            x: side * xAbs,
            y: y + 0.02,
            z: sz,
            rotY: side === -1 ? Math.PI / 2 : -Math.PI / 2,
          });
        }
      }
    }

    // Build ONE efficient InstancedMesh for all spectator seats
    const seatGeo = registry.trackGeometry(new THREE.BoxGeometry(0.56, 0.42, 0.48));
    seatGeo.translate(0, 0.21, 0);
    const seatInstances = new THREE.InstancedMesh(seatGeo, materials.seatBase, seatPositions.length);
    seatInstances.name = 'StadiumSeatsInstanced';
    seatInstances.castShadow = false;
    seatInstances.receiveShadow = true;

    const palette = [0x0f3b5c, 0x15527a, 0x1c6996, 0x0b2c46, 0x1f4b6e];
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    const crowdSlots: { x: number; y: number; z: number; rotY: number }[] = [];

    for (let i = 0; i < seatPositions.length; i++) {
      const s = seatPositions[i];
      dummy.position.set(s.x, s.y, s.z);
      dummy.rotation.set(0, s.rotY, 0);
      dummy.scale.set(1, 0.96 + (i % 5) * 0.02, 1);
      dummy.updateMatrix();
      seatInstances.setMatrixAt(i, dummy.matrix);

      const waveIdx = Math.abs(Math.floor(s.x * 0.35 + s.z * 0.4 + s.y * 1.4)) % palette.length;
      color.setHex(palette[waveIdx]);
      seatInstances.setColorAt(i, color);

      // Deterministic ~62% occupancy in spectator stands
      if ((i * 37 + Math.round(s.y * 10)) % 8 < 5) {
        crowdSlots.push(s);
      }
    }
    seatInstances.instanceMatrix.needsUpdate = true;
    if (seatInstances.instanceColor) seatInstances.instanceColor.needsUpdate = true;
    seatInstances.computeBoundingSphere();
    this.group.add(seatInstances);

    // Single InstancedMesh for atmospheric stadium spectators
    if (crowdSlots.length > 0) {
      const crowdGeo = registry.trackGeometry(new THREE.CapsuleGeometry(0.17, 0.34, 4, 6));
      crowdGeo.translate(0, 0.44, 0);
      const crowdMat = registry.trackMaterial(
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          roughness: 0.78,
          metalness: 0.04,
        }),
      );
      const crowdMesh = new THREE.InstancedMesh(crowdGeo, crowdMat, crowdSlots.length);
      crowdMesh.name = 'StadiumCrowdInstanced';
      const jerseyPalette = [0x0ea5e9, 0xe2e8f0, 0x1e3a5f, 0xe11d48, 0x64748b, 0xfacc15, 0x334155];
      for (let i = 0; i < crowdSlots.length; i++) {
        const s = crowdSlots[i];
        dummy.position.set(s.x, s.y, s.z);
        dummy.rotation.set(0, s.rotY, 0);
        dummy.scale.set(0.95 + (i % 3) * 0.06, 0.92 + (i % 4) * 0.05, 0.92);
        dummy.updateMatrix();
        crowdMesh.setMatrixAt(i, dummy.matrix);
        color.setHex(jerseyPalette[(i * 13) % jerseyPalette.length]);
        crowdMesh.setColorAt(i, color);
      }
      crowdMesh.instanceMatrix.needsUpdate = true;
      if (crowdMesh.instanceColor) crowdMesh.instanceColor.needsUpdate = true;
      crowdMesh.computeBoundingSphere();
      this.crowdMesh = crowdMesh;
      this.crowdTotalCount = crowdSlots.length;
      this.group.add(crowdMesh);
    }

    // Subtle concourse rear floor behind top tiers so camera never sees gaps
    const upperCap = registry.trackGeometry(new THREE.BoxGeometry(hallLength, 0.4, 4.0));
    for (const side of [-1, 1]) {
      const cap = new THREE.Mesh(upperCap, materials.arenaConcrete);
      cap.position.set(0, deckElevation + 1.15 + tiers * tierRise, side * (hallWidth * 0.5 - 2.0));
      this.group.add(cap);
    }
  }

  private buildArchedRoofAndTrusses(materials: MaterialLibrary, registry: ResourceRegistry): void {
    const { hallLength, hallWidth, eaveHeight, apexHeight, trussCount } = ARENA_CONFIG.stadium;
    const { deckElevation } = ARENA_CONFIG.pool;
    const halfL = hallLength * 0.5;
    const halfW = hallWidth * 0.5;
    const archBaseY = deckElevation + eaveHeight - 0.6;
    const archLift = apexHeight - eaveHeight;

    // 1. Curved barrel-vault ceiling shell spanning the full hall overhead (+Y)
    // Default CylinderGeometry arc spans theta 0..PI on the +X half; rotateZ(+PI/2) aims
    // the cylinder axis along X and the curved arch straight upward along +Y.
    const ceilingGeo = registry.trackGeometry(
      new THREE.CylinderGeometry(halfW * 1.06, halfW * 1.06, hallLength + 0.8, 32, 1, true, 0, Math.PI),
    );
    ceilingGeo.rotateZ(Math.PI / 2);
    ceilingGeo.scale(1, (archLift + 1.2) / (halfW * 1.06), 1.0);
    const ceiling = new THREE.Mesh(ceilingGeo, materials.arenaCeilingPanel);
    ceiling.position.set(0, archBaseY, 0);
    ceiling.name = 'ArenaCeilingVault';
    this.group.add(ceiling);

    // Seal both arched gable ends above the West/East rectangular walls so no void gap shows
    const gableGeo = registry.trackGeometry(new THREE.CircleGeometry(halfW * 1.06, 28, 0, Math.PI));
    gableGeo.scale(1.0, (archLift + 1.2) / (halfW * 1.06), 1);
    const westGable = new THREE.Mesh(gableGeo, materials.arenaConcrete);
    westGable.rotation.y = Math.PI / 2;
    westGable.position.set(-halfL + 0.32, archBaseY, 0);
    const eastGable = new THREE.Mesh(gableGeo, materials.arenaConcrete);
    eastGable.rotation.y = -Math.PI / 2;
    eastGable.position.set(halfL - 0.32, archBaseY, 0);
    this.group.add(westGable, eastGable);

    // 2. Arched structural steel roof trusses
    const trussStep = (hallLength - 6.0) / (trussCount - 1);
    const purlinCurvePoints = (x: number) => [
      new THREE.Vector3(x, archBaseY, -halfW + 0.8),
      new THREE.Vector3(x, archBaseY + archLift * 0.72, -halfW * 0.5),
      new THREE.Vector3(x, archBaseY + archLift * 0.94, 0),
      new THREE.Vector3(x, archBaseY + archLift * 0.72, halfW * 0.5),
      new THREE.Vector3(x, archBaseY, halfW - 0.8),
    ];

    for (let i = 0; i < trussCount; i++) {
      const x = -(hallLength - 6.0) * 0.5 + i * trussStep;
      const curve = new THREE.CatmullRomCurve3(purlinCurvePoints(x));
      const upperTube = new THREE.Mesh(
        registry.trackGeometry(new THREE.TubeGeometry(curve, 22, 0.26, 8, false)),
        materials.arenaRoofSteel,
      );
      this.group.add(upperTube);

      // Lower horizontal tension tie beam
      const tieBeam = new THREE.Mesh(
        registry.trackGeometry(new THREE.BoxGeometry(0.28, 0.36, hallWidth - 2.0)),
        materials.arenaRoofSteel,
      );
      tieBeam.position.set(x, archBaseY + 0.55, 0);
      this.group.add(tieBeam);
    }

    // 3. Longitudinal steel catwalk rails linking the trusses overhead
    const railGeo = registry.trackGeometry(new THREE.BoxGeometry(hallLength - 1.5, 0.24, 0.34));
    for (const zLine of [-10.5, -3.5, 3.5, 10.5]) {
      const rail = new THREE.Mesh(railGeo, materials.arenaRoofSteel);
      rail.position.set(0, archBaseY + 0.3, zLine);
      this.group.add(rail);
    }
  }

  private buildOverheadLightingBanks(materials: MaterialLibrary, registry: ResourceRegistry): void {
    const housingGeo = registry.trackGeometry(new THREE.BoxGeometry(2.8, 0.22, 0.95));
    const lensGeo = registry.trackGeometry(new THREE.PlaneGeometry(2.55, 0.72));
    const hangerGeo = registry.trackGeometry(new THREE.CylinderGeometry(0.03, 0.03, 1.35, 6));

    // Four parallel suspended LED floodlight rows aligned over 25m x 20m pool (matches WaterSurface shader)
    for (const zLine of [-10.5, -3.5, 3.5, 10.5]) {
      for (let i = 0; i < 7; i++) {
        const x = -13.5 + i * 4.5;
        const fixture = new THREE.Group();
        fixture.position.set(x, 14.0, zLine);

        const body = new THREE.Mesh(housingGeo, materials.arenaRoofSteel);
        const lens = new THREE.Mesh(lensGeo, materials.ledFixtureEmissive);
        lens.rotation.x = Math.PI / 2;
        lens.position.y = -0.118;

        const hL = new THREE.Mesh(hangerGeo, materials.arenaRoofSteel);
        hL.position.set(-1.1, 0.78, 0);
        const hR = new THREE.Mesh(hangerGeo, materials.arenaRoofSteel);
        hR.position.set(1.1, 0.78, 0);

        fixture.add(body, lens, hL, hR);
        this.group.add(fixture);
      }
    }
  }

  private buildSuspendedScoreboard(materials: MaterialLibrary, registry: ResourceRegistry): void {
    const sbGroup = new THREE.Group();
    sbGroup.name = 'ChampionshipScoreboard';
    sbGroup.position.set(0, 10.4, -20.8);

    const frameW = 11.4;
    const frameH = 4.2;
    const frameD = 0.85;

    const housing = new THREE.Mesh(
      registry.trackGeometry(new THREE.BoxGeometry(frameW, frameH, frameD)),
      materials.scoreboardFrame,
    );
    sbGroup.add(housing);

    const mainScreenGeo = registry.trackGeometry(new THREE.PlaneGeometry(frameW - 0.42, frameH - 0.36));
    const poolFacingScreen = new THREE.Mesh(mainScreenGeo, materials.scoreboardScreen);
    poolFacingScreen.position.set(0, 0, frameD * 0.5 + 0.02);
    sbGroup.add(poolFacingScreen);

    const eastBoard = new THREE.Group();
    eastBoard.position.set(29.2, 8.6, 0);
    eastBoard.rotation.y = -Math.PI / 2;
    const eastHousing = new THREE.Mesh(
      registry.trackGeometry(new THREE.BoxGeometry(10.0, 3.6, 0.5)),
      materials.scoreboardFrame,
    );
    const eastScreen = new THREE.Mesh(
      registry.trackGeometry(new THREE.PlaneGeometry(9.6, 3.2)),
      materials.scoreboardScreen,
    );
    eastScreen.position.set(0, 0, 0.27);
    eastBoard.add(eastHousing, eastScreen);
    this.group.add(eastBoard);

    const strutGeo = registry.trackGeometry(new THREE.BoxGeometry(0.28, 0.28, 3.6));
    for (const cx of [-4.2, 4.2]) {
      for (const cy of [-1.2, 1.2]) {
        const strut = new THREE.Mesh(strutGeo, materials.arenaRoofSteel);
        strut.position.set(cx, cy, -1.9);
        sbGroup.add(strut);
      }
    }

    this.group.add(sbGroup);
  }

  private buildRibbonBoards(materials: MaterialLibrary, registry: ResourceRegistry): void {
    const { deckElevation } = ARENA_CONFIG.pool;
    const boardH = 0.85;
    const longBoardGeo = registry.trackGeometry(new THREE.PlaneGeometry(40.0, boardH));
    const endBoardGeo = registry.trackGeometry(new THREE.PlaneGeometry(19.6, boardH));

    const nBoard = new THREE.Mesh(longBoardGeo, materials.ribbonBanner);
    nBoard.position.set(0, deckElevation + 0.62, -14.2);
    const sBoard = new THREE.Mesh(longBoardGeo, materials.ribbonBanner);
    sBoard.rotation.y = Math.PI;
    sBoard.position.set(0, deckElevation + 0.62, 14.2);

    const wBoard = new THREE.Mesh(endBoardGeo, materials.ribbonBanner);
    wBoard.rotation.y = Math.PI / 2;
    wBoard.position.set(-20.4, deckElevation + 0.62, 0);
    const eBoard = new THREE.Mesh(endBoardGeo, materials.ribbonBanner);
    eBoard.rotation.y = -Math.PI / 2;
    eBoard.position.set(20.4, deckElevation + 0.62, 0);

    this.group.add(nBoard, sBoard, wBoard, eBoard);
  }
}
