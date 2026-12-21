export const ARENA_CONFIG = {
  /**
   * World Aquatics 2026 Men's Water Polo Field of Play (1 Three.js unit = 1 real-world meter):
   * - Main playing field between goal lines: 25.00m (x = -12.50m to +12.50m)
   * - Field width between side lines: 20.00m (z = -10.00m to +10.00m)
   * - Water depth: 2.20m (>= 2.00m World Aquatics minimum)
   * - Basin length includes 1.70m goal-box clearance behind each goal line (28.40m total)
   */
  pool: {
    fieldLength: 25.0,
    basinLength: 28.4,
    width: 20.0,
    depth: 2.2,
    waterLevel: 0.0,
    deckElevation: 0.34,
    gutterWidth: 0.44,
    floorLaneCount: 8,
    zones: {
      twoMeter: 2.0,
      fiveMeter: 5.0,
      sixMeter: 6.0,
    },
  },
  deck: {
    outerLength: 48.0,
    outerWidth: 34.0,
  },
  goal: {
    innerWidth: 3.0,
    innerHeight: 0.9,
    depth: 1.0,
    frameThickness: 0.075,
    /** Front face X position (goal line sits flush on +/-12.50m). */
    lineX: 12.5,
  },
  ball: {
    radius: 0.112,
    /** 70cm circumference / ~22.4cm diameter official size 5 men's water polo ball. */
  },
  stadium: {
    hallLength: 60.0,
    hallWidth: 46.0,
    eaveHeight: 12.8,
    apexHeight: 17.5,
    trussCount: 9,
    tiers: 7,
    tierRise: 0.56,
    tierDepth: 0.92,
  },
} as const;

export const ZONE_COLORS = {
  goalLine: 0xf8fafc,
  twoMeter: 0xef4444,
  fiveMeter: 0xfacc15,
  sixMeter: 0xf59e0b,
  halfDistance: 0x10b981,
  laneWhite: 0xf1f5f9,
  laneBlue: 0x0284c7,
} as const;
