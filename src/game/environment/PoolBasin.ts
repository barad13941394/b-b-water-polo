import * as THREE from 'three';
import { ARENA_CONFIG, ZONE_COLORS } from '../config/ArenaConfig';
import type { GraphicsQuality } from '../config/SettingsConfig';
import type { MaterialLibrary } from '../assets/MaterialLibrary';
import type { ResourceRegistry } from '../core/ResourceRegistry';

export class PoolBasin {
  public readonly group = new THREE.Group();
  public readonly fieldZonesGroup = new THREE.Group();
  private readonly laneFloatMeshes: THREE.InstancedMesh[] = [];
  private readonly floatBaseTransforms: { x: number; z: number; mat: THREE.InstancedMesh; idx: number }[] = [];
  private readonly dummyMatrix = new THREE.Matrix4();
  private readonly dummyPos = new THREE.Vector3();
  private readonly dummyQuat = new THREE.Quaternion();
  private readonly dummyScale = new THREE.Vector3(1, 1, 1);
  private floatUpdateTick = 0;

  constructor(materials: MaterialLibrary, registry: ResourceRegistry) {
    this.group.name = 'CompetitionPoolBasin';
    this.fieldZonesGroup.name = 'WaterPoloFieldZones';

    this.buildBasinFloorAndWalls(materials, registry);
    this.buildOverflowGuttersAndCoping(materials, registry);
    this.buildDeckSurround(materials, registry);
    this.buildSwimmingLaneMarkings(materials, registry);
    this.buildWaterPoloFieldMarkings(registry);
    this.buildFloatingBoundaryRopes(materials, registry);
    this.buildDeckZoneMarkers(materials, registry);
    this.buildCornerLadders(materials, registry);
    this.buildTeamBenchesAndScorerDesk(materials, registry);

    this.group.add(this.fieldZonesGroup);
  }

  private buildBasinFloorAndWalls(materials: MaterialLibrary, registry: ResourceRegistry): void {
    const { basinLength, width, depth, deckElevation } = ARENA_CONFIG.pool;
    const halfL = basinLength * 0.5;
    const halfW = width * 0.5;
    const wallHeight = depth + deckElevation;
    const wallCenterY = (deckElevation - depth) * 0.5;

    // 1. Tiled pool floor
    const floorGeo = registry.trackGeometry(new THREE.PlaneGeometry(basinLength, width));
    const floor = new THREE.Mesh(floorGeo, materials.poolFloorTile);
    floor.name = 'PoolFloor';
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -depth;
    floor.receiveShadow = true;
    this.group.add(floor);

    // 2. Long inner walls (North -Z, South +Z)
    const longWallGeo = registry.trackGeometry(new THREE.PlaneGeometry(basinLength, wallHeight));
    const northWall = new THREE.Mesh(longWallGeo, materials.poolWallTile);
    northWall.name = 'PoolWallNorth';
    northWall.position.set(0, wallCenterY, -halfW);
    northWall.receiveShadow = true;
    this.group.add(northWall);

    const southWall = new THREE.Mesh(longWallGeo, materials.poolWallTile);
    southWall.name = 'PoolWallSouth';
    southWall.rotation.y = Math.PI;
    southWall.position.set(0, wallCenterY, halfW);
    southWall.receiveShadow = true;
    this.group.add(southWall);

    // 3. End inner walls (West -X, East +X)
    const endWallGeo = registry.trackGeometry(new THREE.PlaneGeometry(width, wallHeight));
    const westWall = new THREE.Mesh(endWallGeo, materials.poolWallTile);
    westWall.name = 'PoolWallWest';
    westWall.rotation.y = Math.PI / 2;
    westWall.position.set(-halfL, wallCenterY, 0);
    westWall.receiveShadow = true;
    this.group.add(westWall);

    const eastWall = new THREE.Mesh(endWallGeo, materials.poolWallTile);
    eastWall.name = 'PoolWallEast';
    eastWall.rotation.y = -Math.PI / 2;
    eastWall.position.set(halfL, wallCenterY, 0);
    eastWall.receiveShadow = true;
    this.group.add(eastWall);

    // 4. Waterline accent tile band (dark championship navy right beneath deck coping)
    const bandHeight = 0.22;
    const longBandGeo = registry.trackGeometry(new THREE.PlaneGeometry(basinLength - 0.02, bandHeight));
    const endBandGeo = registry.trackGeometry(new THREE.PlaneGeometry(width - 0.02, bandHeight));

    const nBand = new THREE.Mesh(longBandGeo, materials.poolLaneDarkBlue);
    nBand.position.set(0, 0.05, -halfW + 0.01);
    const sBand = new THREE.Mesh(longBandGeo, materials.poolLaneDarkBlue);
    sBand.rotation.y = Math.PI;
    sBand.position.set(0, 0.05, halfW - 0.01);
    const wBand = new THREE.Mesh(endBandGeo, materials.poolLaneDarkBlue);
    wBand.rotation.y = Math.PI / 2;
    wBand.position.set(-halfL + 0.01, 0.05, 0);
    const eBand = new THREE.Mesh(endBandGeo, materials.poolLaneDarkBlue);
    eBand.rotation.y = -Math.PI / 2;
    eBand.position.set(halfL - 0.01, 0.05, 0);
    this.group.add(nBand, sBand, wBand, eBand);
  }

  private buildOverflowGuttersAndCoping(materials: MaterialLibrary, registry: ResourceRegistry): void {
    const { basinLength, width, deckElevation, gutterWidth } = ARENA_CONFIG.pool;
    const copingW = 0.28;
    const copingH = 0.06;
    const yGutter = deckElevation - 0.015;
    const yCoping = deckElevation + copingH * 0.5 - 0.01;

    // White slotted drainage grates framing all 4 sides
    const longGrateGeo = registry.trackGeometry(
      new THREE.BoxGeometry(basinLength + gutterWidth * 2, 0.03, gutterWidth),
    );
    const endGrateGeo = registry.trackGeometry(
      new THREE.BoxGeometry(gutterWidth, 0.03, width),
    );

    const nGrate = new THREE.Mesh(longGrateGeo, materials.gutterGrate);
    nGrate.position.set(0, yGutter, -(width * 0.5 + gutterWidth * 0.5));
    nGrate.receiveShadow = true;

    const sGrate = new THREE.Mesh(longGrateGeo, materials.gutterGrate);
    sGrate.position.set(0, yGutter, width * 0.5 + gutterWidth * 0.5);
    sGrate.receiveShadow = true;

    const wGrate = new THREE.Mesh(endGrateGeo, materials.gutterGrate);
    wGrate.position.set(-(basinLength * 0.5 + gutterWidth * 0.5), yGutter, 0);
    wGrate.receiveShadow = true;

    const eGrate = new THREE.Mesh(endGrateGeo, materials.gutterGrate);
    eGrate.position.set(basinLength * 0.5 + gutterWidth * 0.5, yGutter, 0);
    eGrate.receiveShadow = true;
    this.group.add(nGrate, sGrate, wGrate, eGrate);

    // Outer white ceramic coping curb wrapping gutter perimeter
    const cOffsetZ = width * 0.5 + gutterWidth + copingW * 0.5;
    const cOffsetX = basinLength * 0.5 + gutterWidth + copingW * 0.5;

    const longCopingGeo = registry.trackGeometry(
      new THREE.BoxGeometry(basinLength + (gutterWidth + copingW) * 2, copingH, copingW),
    );
    const endCopingGeo = registry.trackGeometry(
      new THREE.BoxGeometry(copingW, copingH, width + gutterWidth * 2),
    );

    const nCop = new THREE.Mesh(longCopingGeo, materials.poolCoping);
    nCop.position.set(0, yCoping, -cOffsetZ);
    nCop.receiveShadow = true;
    nCop.castShadow = true;

    const sCop = new THREE.Mesh(longCopingGeo, materials.poolCoping);
    sCop.position.set(0, yCoping, cOffsetZ);
    sCop.receiveShadow = true;
    sCop.castShadow = true;

    const wCop = new THREE.Mesh(endCopingGeo, materials.poolCoping);
    wCop.position.set(-cOffsetX, yCoping, 0);
    wCop.receiveShadow = true;
    wCop.castShadow = true;

    const eCop = new THREE.Mesh(endCopingGeo, materials.poolCoping);
    eCop.position.set(cOffsetX, yCoping, 0);
    eCop.receiveShadow = true;
    eCop.castShadow = true;
    this.group.add(nCop, sCop, wCop, eCop);
  }

  private buildDeckSurround(materials: MaterialLibrary, registry: ResourceRegistry): void {
    const { basinLength, width, deckElevation, gutterWidth } = ARENA_CONFIG.pool;
    const { hallLength, hallWidth } = ARENA_CONFIG.stadium;
    const innerHalfL = basinLength * 0.5 + gutterWidth;
    const innerHalfW = width * 0.5 + gutterWidth;
    const deckThick = 0.28;
    const deckY = deckElevation - deckThick * 0.5;

    // Build 4 seamless surround slabs around the open pool cutout
    const sideDepth = (hallWidth - innerHalfW * 2) * 0.5;
    const longSlabGeo = registry.trackGeometry(new THREE.BoxGeometry(hallLength, deckThick, sideDepth));

    const northDeck = new THREE.Mesh(longSlabGeo, materials.poolDeck);
    northDeck.position.set(0, deckY, -(innerHalfW + sideDepth * 0.5));
    northDeck.receiveShadow = true;

    const southDeck = new THREE.Mesh(longSlabGeo, materials.poolDeck);
    southDeck.position.set(0, deckY, innerHalfW + sideDepth * 0.5);
    southDeck.receiveShadow = true;

    const endLen = (hallLength - innerHalfL * 2) * 0.5;
    const endSlabGeo = registry.trackGeometry(new THREE.BoxGeometry(endLen, deckThick, innerHalfW * 2));

    const westDeck = new THREE.Mesh(endSlabGeo, materials.poolDeck);
    westDeck.position.set(-(innerHalfL + endLen * 0.5), deckY, 0);
    westDeck.receiveShadow = true;

    const eastDeck = new THREE.Mesh(endSlabGeo, materials.poolDeck);
    eastDeck.position.set(innerHalfL + endLen * 0.5, deckY, 0);
    eastDeck.receiveShadow = true;

    this.group.add(northDeck, southDeck, westDeck, eastDeck);
  }

  private buildSwimmingLaneMarkings(materials: MaterialLibrary, registry: ResourceRegistry): void {
    const { basinLength, width, depth, floorLaneCount } = ARENA_CONFIG.pool;
    const floorY = -depth + 0.014;
    const laneSpacing = width / floorLaneCount; // 2.5m wide official lanes
    const lineLen = basinLength - 3.6;
    const lineThick = 0.26;

    const mainStripeGeo = registry.trackGeometry(new THREE.PlaneGeometry(lineLen, lineThick));
    const tCapGeo = registry.trackGeometry(new THREE.PlaneGeometry(0.28, 1.05));
    const wallTargetGeo = registry.trackGeometry(new THREE.PlaneGeometry(0.95, 0.3));
    const wallStemGeo = registry.trackGeometry(new THREE.PlaneGeometry(0.22, 0.92));

    for (let i = 0; i < floorLaneCount; i++) {
      const zCenter = -width * 0.5 + (i + 0.5) * laneSpacing;

      // Longitudinal bottom stripe
      const stripe = new THREE.Mesh(mainStripeGeo, materials.poolLaneDarkBlue);
      stripe.rotation.x = -Math.PI / 2;
      stripe.position.set(0, floorY, zCenter);
      this.group.add(stripe);

      // T-bars at both ends of each lane
      for (const endDir of [-1, 1]) {
        const tBar = new THREE.Mesh(tCapGeo, materials.poolLaneDarkBlue);
        tBar.rotation.x = -Math.PI / 2;
        tBar.position.set(endDir * (lineLen * 0.5), floorY, zCenter);
        this.group.add(tBar);

        // Matching wall target cross on West / East pool walls
        const wx = endDir * (basinLength * 0.5 - 0.018);
        const wCrossH = new THREE.Mesh(wallTargetGeo, materials.poolLaneDarkBlue);
        wCrossH.rotation.y = endDir === -1 ? Math.PI / 2 : -Math.PI / 2;
        wCrossH.position.set(wx, -0.78, zCenter);
        this.group.add(wCrossH);

        const wCrossV = new THREE.Mesh(wallStemGeo, materials.poolLaneDarkBlue);
        wCrossV.rotation.y = endDir === -1 ? Math.PI / 2 : -Math.PI / 2;
        wCrossV.position.set(wx, -1.16, zCenter);
        this.group.add(wCrossV);
      }
    }

    // Subtle crisp mid-pool underwater centerline marking (kept under lane system)
    const halfLineGeo = registry.trackGeometry(new THREE.PlaneGeometry(0.16, width - 0.8));
    const halfLineMat = registry.trackMaterial(
      new THREE.MeshStandardMaterial({
        color: 0x0ea5e9,
        roughness: 0.35,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
    );
    const midStripe = new THREE.Mesh(halfLineGeo, halfLineMat);
    midStripe.rotation.x = -Math.PI / 2;
    midStripe.position.set(0, floorY + 0.002, 0);
    this.group.add(midStripe);
  }

  /**
   * Official World Aquatics 2026 non-colliding water polo field markings (25.0m x 20.0m):
   *   - Goal lines (white, x = +/-12.50m)
   *   - 2-meter lines (red, x = +/-10.50m)
   *   - 5-meter penalty lines (yellow, x = +/-7.50m)
   *   - 6-meter direct-shot / foul lines (amber-yellow, x = +/-6.50m)
   *   - Center / half-distance line + kickoff circle (green, x = 0.0m)
   *   - Side boundaries (white, z = +/-9.72m along 25.0m field length)
   */
  private buildWaterPoloFieldMarkings(registry: ResourceRegistry): void {
    const { fieldLength, width, depth, deckElevation, zones } = ARENA_CONFIG.pool;
    const halfL = fieldLength * 0.5;
    const halfW = width * 0.5;
    const sideZ = halfW - 0.28;
    const floorY = -depth + 0.02;
    const surfaceY = 0.014;
    const wallSpanY = depth + deckElevation - 0.06;
    const wallCenterY = (deckElevation - depth) * 0.5;

    const markingsGroup = new THREE.Group();
    markingsGroup.name = 'WaterPoloFieldMarkings';

    // Shared geometries across all transverse and longitudinal lines
    const crossFloorGeo = registry.trackGeometry(new THREE.PlaneGeometry(0.18, sideZ * 2));
    const crossSurfGeo = registry.trackGeometry(new THREE.PlaneGeometry(0.13, sideZ * 2));
    const wallBandGeo = registry.trackGeometry(new THREE.PlaneGeometry(0.16, wallSpanY));
    const sideFloorGeo = registry.trackGeometry(new THREE.PlaneGeometry(fieldLength, 0.16));
    const sideSurfGeo = registry.trackGeometry(new THREE.PlaneGeometry(fieldLength, 0.12));
    const centerRingGeo = registry.trackGeometry(new THREE.RingGeometry(1.12, 1.28, 36));
    const centerDotGeo = registry.trackGeometry(new THREE.CircleGeometry(0.16, 20));

    const makeFloorMat = (color: number) =>
      registry.trackMaterial(
        new THREE.MeshStandardMaterial({
          color,
          roughness: 0.42,
          metalness: 0.02,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
        }),
      );

    const makeSurfaceMat = (color: number, opacity: number) =>
      registry.trackMaterial(
        new THREE.MeshBasicMaterial({
          color,
          transparent: true,
          opacity,
          depthWrite: false,
          depthTest: true,
          side: THREE.DoubleSide,
        }),
      );

    const whiteFloor = makeFloorMat(ZONE_COLORS.goalLine);
    const redFloor = makeFloorMat(ZONE_COLORS.twoMeter);
    const fiveFloor = makeFloorMat(ZONE_COLORS.fiveMeter);
    const sixFloor = makeFloorMat(ZONE_COLORS.sixMeter);
    const greenFloor = makeFloorMat(ZONE_COLORS.halfDistance);

    const whiteSurf = makeSurfaceMat(ZONE_COLORS.goalLine, 0.62);
    const redSurf = makeSurfaceMat(ZONE_COLORS.twoMeter, 0.62);
    const fiveSurf = makeSurfaceMat(ZONE_COLORS.fiveMeter, 0.64);
    const sixSurf = makeSurfaceMat(ZONE_COLORS.sixMeter, 0.56);
    const greenSurf = makeSurfaceMat(ZONE_COLORS.halfDistance, 0.66);
    const sideSurf = makeSurfaceMat(0xe0f2fe, 0.54);

    const transverseLines: {
      name: string;
      x: number;
      floorMat: THREE.MeshStandardMaterial;
      surfMat: THREE.MeshBasicMaterial;
      scaleX?: number;
    }[] = [
      { name: 'GoalLineWest', x: -halfL, floorMat: whiteFloor, surfMat: whiteSurf },
      { name: 'TwoMeterLineWest', x: -halfL + zones.twoMeter, floorMat: redFloor, surfMat: redSurf },
      { name: 'FiveMeterLineWest', x: -halfL + zones.fiveMeter, floorMat: fiveFloor, surfMat: fiveSurf, scaleX: 0.92 },
      { name: 'SixMeterLineWest', x: -halfL + zones.sixMeter, floorMat: sixFloor, surfMat: sixSurf, scaleX: 0.85 },
      { name: 'CenterLine', x: 0, floorMat: greenFloor, surfMat: greenSurf, scaleX: 1.18 },
      { name: 'SixMeterLineEast', x: halfL - zones.sixMeter, floorMat: sixFloor, surfMat: sixSurf, scaleX: 0.85 },
      { name: 'FiveMeterLineEast', x: halfL - zones.fiveMeter, floorMat: fiveFloor, surfMat: fiveSurf, scaleX: 0.92 },
      { name: 'TwoMeterLineEast', x: halfL - zones.twoMeter, floorMat: redFloor, surfMat: redSurf },
      { name: 'GoalLineEast', x: halfL, floorMat: whiteFloor, surfMat: whiteSurf },
    ];

    for (const line of transverseLines) {
      const sx = line.scaleX ?? 1;

      const floorLine = new THREE.Mesh(crossFloorGeo, line.floorMat);
      floorLine.name = `${line.name}_Floor`;
      floorLine.rotation.x = -Math.PI / 2;
      floorLine.position.set(line.x, floorY, 0);
      floorLine.scale.x = sx;
      markingsGroup.add(floorLine);

      const surfLine = new THREE.Mesh(crossSurfGeo, line.surfMat);
      surfLine.name = `${line.name}_Surface`;
      surfLine.rotation.x = -Math.PI / 2;
      surfLine.position.set(line.x, surfaceY, 0);
      surfLine.scale.x = sx;
      surfLine.renderOrder = 3;
      markingsGroup.add(surfLine);

      // Vertical stripes up North & South inner pool walls so low angles read cleanly
      const northWallStrip = new THREE.Mesh(wallBandGeo, line.floorMat);
      northWallStrip.position.set(line.x, wallCenterY, -halfW + 0.018);
      northWallStrip.scale.x = sx;
      markingsGroup.add(northWallStrip);

      const southWallStrip = new THREE.Mesh(wallBandGeo, line.floorMat);
      southWallStrip.rotation.y = Math.PI;
      southWallStrip.position.set(line.x, wallCenterY, halfW - 0.018);
      southWallStrip.scale.x = sx;
      markingsGroup.add(southWallStrip);
    }

    // Center kickoff ring & dot (floor + subtle water-plane indicator)
    const floorRing = new THREE.Mesh(centerRingGeo, greenFloor);
    floorRing.name = 'CenterCircle_Floor';
    floorRing.rotation.x = -Math.PI / 2;
    floorRing.position.set(0, floorY + 0.001, 0);
    markingsGroup.add(floorRing);

    const surfRing = new THREE.Mesh(centerRingGeo, greenSurf);
    surfRing.name = 'CenterCircle_Surface';
    surfRing.rotation.x = -Math.PI / 2;
    surfRing.position.set(0, surfaceY, 0);
    surfRing.renderOrder = 3;
    markingsGroup.add(surfRing);

    const surfDot = new THREE.Mesh(centerDotGeo, greenSurf);
    surfDot.rotation.x = -Math.PI / 2;
    surfDot.position.set(0, surfaceY, 0);
    surfDot.renderOrder = 3;
    markingsGroup.add(surfDot);

    // Side boundaries running the full 25m field of play along North (-Z) and South (+Z)
    for (const [label, zPos] of [['SideBoundaryNorth', -sideZ], ['SideBoundarySouth', sideZ]] as const) {
      const floorSide = new THREE.Mesh(sideFloorGeo, whiteFloor);
      floorSide.name = `${label}_Floor`;
      floorSide.rotation.x = -Math.PI / 2;
      floorSide.position.set(0, floorY, zPos);
      markingsGroup.add(floorSide);

      const surfSide = new THREE.Mesh(sideSurfGeo, sideSurf);
      surfSide.name = `${label}_Surface`;
      surfSide.rotation.x = -Math.PI / 2;
      surfSide.position.set(0, surfaceY, zPos);
      surfSide.renderOrder = 3;
      markingsGroup.add(surfSide);
    }

    this.fieldZonesGroup.add(markingsGroup);
  }

  private buildFloatingBoundaryRopes(materials: MaterialLibrary, registry: ResourceRegistry): void {
    const { fieldLength, width } = ARENA_CONFIG.pool;
    const halfL = fieldLength * 0.5;
    const floatGeo = registry.trackGeometry(new THREE.CylinderGeometry(0.068, 0.068, 0.145, 10));
    floatGeo.rotateZ(Math.PI / 2);

    const floatSpacing = 0.21;
    const countPerSide = Math.floor(fieldLength / floatSpacing);
    const totalFloats = countPerSide * 2;

    // Single InstancedMesh for all floating lane-rope buoys (color per World Aquatics zone!)
    const floatMat = registry.trackMaterial(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.48,
        metalness: 0.06,
      }),
    );
    const instanced = new THREE.InstancedMesh(floatGeo, floatMat, totalFloats);
    instanced.name = 'BoundaryLaneRopeFloats';
    instanced.castShadow = false;
    instanced.receiveShadow = true;

    const color = new THREE.Color();
    let idx = 0;

    const { zones } = ARENA_CONFIG.pool;
    for (const zSide of [-(width * 0.5 - 0.28), width * 0.5 - 0.28]) {
      for (let i = 0; i < countPerSide; i++) {
        const x = -halfL + (i + 0.5) * floatSpacing;
        const distFromGoal = Math.min(Math.abs(x + halfL), Math.abs(x - halfL));

        // Official World Aquatics 2026 lane rope color zoning (2m red, 5m yellow, 6m amber, 0m green)
        if (Math.abs(x) < 0.24) {
          color.setHex(ZONE_COLORS.halfDistance); // Green center line
        } else if (distFromGoal < zones.twoMeter) {
          color.setHex(ZONE_COLORS.twoMeter); // Red 2m zone
        } else if (distFromGoal < zones.fiveMeter) {
          color.setHex(ZONE_COLORS.fiveMeter); // Yellow 5m penalty zone
        } else if (distFromGoal < zones.sixMeter) {
          color.setHex(ZONE_COLORS.sixMeter); // Amber 6m foul zone
        } else {
          color.setHex(i % 2 === 0 ? ZONE_COLORS.laneWhite : ZONE_COLORS.laneBlue);
        }

        this.dummyPos.set(x, 0, zSide);
        this.dummyQuat.identity();
        this.dummyMatrix.compose(this.dummyPos, this.dummyQuat, this.dummyScale);
        instanced.setMatrixAt(idx, this.dummyMatrix);
        instanced.setColorAt(idx, color);
        this.floatBaseTransforms.push({ x, z: zSide, mat: instanced, idx });
        idx++;
      }
    }

    instanced.instanceMatrix.needsUpdate = true;
    if (instanced.instanceColor) instanced.instanceColor.needsUpdate = true;
    instanced.computeBoundingSphere();

    // Goal-line visual cables (floating white rope indicators across both ends outside goal mouth)
    const ropeLineGeo = registry.trackGeometry(new THREE.CylinderGeometry(0.014, 0.014, fieldLength + 2.8, 6));
    ropeLineGeo.rotateZ(Math.PI / 2);
    for (const zSide of [-(width * 0.5 - 0.28), width * 0.5 - 0.28]) {
      const cable = new THREE.Mesh(ropeLineGeo, materials.stainlessSteel);
      cable.position.set(0, 0.01, zSide);
      this.fieldZonesGroup.add(cable);
    }

    this.laneFloatMeshes.push(instanced);
    this.fieldZonesGroup.add(instanced);
  }

  private buildDeckZoneMarkers(materials: MaterialLibrary, registry: ResourceRegistry): void {
    const { fieldLength, width, deckElevation, zones } = ARENA_CONFIG.pool;
    const halfL = fieldLength * 0.5;
    const zEdge = width * 0.5 + 0.85;

    const coneGeo = registry.trackGeometry(new THREE.ConeGeometry(0.14, 0.34, 4));
    const baseGeo = registry.trackGeometry(new THREE.BoxGeometry(0.32, 0.04, 0.32));

    const markers: { x: number; mat: THREE.MeshStandardMaterial }[] = [
      { x: -halfL, mat: materials.deckConeWhite },
      { x: -halfL + zones.twoMeter, mat: materials.deckConeRed },
      { x: -halfL + zones.fiveMeter, mat: materials.deckConeYellow },
      { x: -halfL + zones.sixMeter, mat: materials.deckConeYellow },
      { x: 0, mat: materials.deckConeGreen },
      { x: halfL - zones.sixMeter, mat: materials.deckConeYellow },
      { x: halfL - zones.fiveMeter, mat: materials.deckConeYellow },
      { x: halfL - zones.twoMeter, mat: materials.deckConeRed },
      { x: halfL, mat: materials.deckConeWhite },
    ];

    for (const side of [-1, 1]) {
      const z = side * zEdge;
      for (const m of markers) {
        const coneGroup = new THREE.Group();
        coneGroup.position.set(m.x, deckElevation, z);

        const base = new THREE.Mesh(baseGeo, materials.benchSlate);
        base.position.y = 0.02;
        base.castShadow = true;

        const cone = new THREE.Mesh(coneGeo, m.mat);
        cone.position.y = 0.21;
        cone.rotation.y = Math.PI / 4;
        cone.castShadow = true;

        coneGroup.add(base, cone);
        this.fieldZonesGroup.add(coneGroup);
      }
    }
  }

  private buildCornerLadders(materials: MaterialLibrary, registry: ResourceRegistry): void {
    const { basinLength, width, deckElevation } = ARENA_CONFIG.pool;
    const corners: [number, number, number][] = [
      [-(basinLength * 0.5 - 1.2), -(width * 0.5 + 0.22), 0],
      [basinLength * 0.5 - 1.2, -(width * 0.5 + 0.22), 0],
      [-(basinLength * 0.5 - 1.2), width * 0.5 + 0.22, Math.PI],
      [basinLength * 0.5 - 1.2, width * 0.5 + 0.22, Math.PI],
    ];

    const railCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -1.3, 0.24),
      new THREE.Vector3(0, deckElevation + 0.55, 0.24),
      new THREE.Vector3(0, deckElevation + 0.88, 0.0),
      new THREE.Vector3(0, deckElevation + 0.72, -0.34),
      new THREE.Vector3(0, deckElevation, -0.4),
    ]);
    const railGeo = registry.trackGeometry(new THREE.TubeGeometry(railCurve, 18, 0.026, 8, false));
    const rungGeo = registry.trackGeometry(new THREE.BoxGeometry(0.46, 0.028, 0.08));

    for (const [cx, cz, rotY] of corners) {
      const ladder = new THREE.Group();
      ladder.position.set(cx, 0, cz);
      ladder.rotation.y = rotY;

      for (const sideX of [-0.24, 0.24]) {
        const rail = new THREE.Mesh(railGeo, materials.stainlessSteel);
        rail.position.x = sideX;
        rail.castShadow = true;
        ladder.add(rail);
      }

      for (const ry of [-0.95, -0.62, -0.28, 0.04]) {
        const rung = new THREE.Mesh(rungGeo, materials.stainlessSteel);
        rung.position.set(0, ry, 0.24);
        ladder.add(rung);
      }

      this.group.add(ladder);
    }
  }

  private buildTeamBenchesAndScorerDesk(materials: MaterialLibrary, registry: ResourceRegistry): void {
    const { basinLength, width, deckElevation } = ARENA_CONFIG.pool;
    const benchZ = -(width * 0.5 + 4.0);

    // Home & Away Team Benches on the North deck behind referee walkway
    const seatGeo = registry.trackGeometry(new THREE.BoxGeometry(0.54, 0.08, 0.48));
    const backGeo = registry.trackGeometry(new THREE.BoxGeometry(0.54, 0.44, 0.08));
    const beamGeo = registry.trackGeometry(new THREE.BoxGeometry(4.4, 0.1, 0.24));
    const legGeo = registry.trackGeometry(new THREE.BoxGeometry(0.12, 0.42, 0.46));

    for (const bx of [-8.6, 8.6]) {
      const bench = new THREE.Group();
      bench.position.set(bx, deckElevation, benchZ);

      const beam = new THREE.Mesh(beamGeo, materials.benchSlate);
      beam.position.set(0, 0.36, 0);
      beam.castShadow = true;
      bench.add(beam);

      for (const lx of [-1.75, 0, 1.75]) {
        const leg = new THREE.Mesh(legGeo, materials.benchSlate);
        leg.position.set(lx, 0.21, 0);
        leg.castShadow = true;
        bench.add(leg);
      }

      for (let i = 0; i < 6; i++) {
        const sx = -1.75 + i * 0.7;
        const seat = new THREE.Mesh(seatGeo, materials.benchBlue);
        seat.position.set(sx, 0.44, 0.04);
        seat.castShadow = true;

        const back = new THREE.Mesh(backGeo, materials.benchBlue);
        back.position.set(sx, 0.66, -0.18);
        back.castShadow = true;
        bench.add(seat, back);
      }
      this.group.add(bench);
    }

    // Center Scorer's Table on North deck
    const desk = new THREE.Group();
    desk.position.set(0, deckElevation, benchZ - 0.1);
    const deskTop = new THREE.Mesh(registry.trackGeometry(new THREE.BoxGeometry(3.8, 0.08, 0.92)), materials.poolCoping);
    deskTop.position.y = 0.78;
    deskTop.castShadow = true;
    deskTop.receiveShadow = true;

    const deskBody = new THREE.Mesh(registry.trackGeometry(new THREE.BoxGeometry(3.6, 0.74, 0.82)), materials.benchSlate);
    deskBody.position.y = 0.37;
    deskBody.castShadow = true;
    deskBody.receiveShadow = true;

    const frontAccent = new THREE.Mesh(registry.trackGeometry(new THREE.BoxGeometry(3.55, 0.14, 0.04)), materials.benchBlue);
    frontAccent.position.set(0, 0.54, 0.42);
    desk.add(deskTop, deskBody, frontAccent);
    this.group.add(desk);

    // 4 Corner Shot-Clock Pedestals around the championship pool deck
    const pedBaseGeo = registry.trackGeometry(new THREE.BoxGeometry(0.68, 0.1, 0.68));
    const pedPostGeo = registry.trackGeometry(new THREE.CylinderGeometry(0.055, 0.065, 1.12, 10));
    const pedBoxGeo = registry.trackGeometry(new THREE.BoxGeometry(0.84, 0.52, 0.24));
    const pedFaceGeo = registry.trackGeometry(new THREE.PlaneGeometry(0.74, 0.42));
    const clockFaceMat = registry.trackMaterial(
      new THREE.MeshStandardMaterial({
        color: 0x111827,
        emissive: 0xf97316,
        emissiveIntensity: 0.55,
        roughness: 0.35,
      }),
    );

    const scX = basinLength * 0.5 + 1.35;
    const scZ = width * 0.5 + 1.35;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const sc = new THREE.Group();
        sc.name = `CornerShotClock_${sx < 0 ? 'W' : 'E'}${sz < 0 ? 'N' : 'S'}`;
        sc.position.set(sx * scX, deckElevation, sz * scZ);
        sc.lookAt(0, deckElevation, 0);

        const base = new THREE.Mesh(pedBaseGeo, materials.benchSlate);
        base.position.y = 0.05;
        base.castShadow = true;

        const post = new THREE.Mesh(pedPostGeo, materials.stainlessSteel);
        post.position.y = 0.62;
        post.castShadow = true;

        const housing = new THREE.Mesh(pedBoxGeo, materials.scoreboardFrame);
        housing.position.y = 1.24;
        housing.castShadow = true;

        const face = new THREE.Mesh(pedFaceGeo, clockFaceMat);
        face.position.set(0, 1.24, 0.125);

        sc.add(base, post, housing, face);
        this.group.add(sc);
      }
    }
  }

  public setFieldZonesVisible(visible: boolean): void {
    this.fieldZonesGroup.visible = visible;
  }

  public update(getWaveHeightAt: (x: number, z: number) => number, quality: GraphicsQuality = 'high'): void {
    this.floatUpdateTick += 1;
    const stride = quality === 'low' ? 3 : quality === 'medium' ? 2 : 1;
    if (this.floatUpdateTick % stride !== 0) return;

    this.dummyMatrix.identity();
    for (let i = 0; i < this.floatBaseTransforms.length; i++) {
      const f = this.floatBaseTransforms[i];
      const wy = getWaveHeightAt(f.x, f.z);
      this.dummyMatrix.setPosition(f.x, wy + 0.008, f.z);
      f.mat.setMatrixAt(f.idx, this.dummyMatrix);
    }
    for (let i = 0; i < this.laneFloatMeshes.length; i++) {
      this.laneFloatMeshes[i].instanceMatrix.needsUpdate = true;
    }
  }
}
