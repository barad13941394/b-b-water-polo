import * as THREE from 'three';
import type { ResourceRegistry } from '../core/ResourceRegistry';

export interface ProceduralTextureSet {
  poolTileMap: THREE.CanvasTexture;
  poolTileBump: THREE.CanvasTexture;
  deckTileMap: THREE.CanvasTexture;
  deckTileRoughness: THREE.CanvasTexture;
  gutterGrateMap: THREE.CanvasTexture;
  woodSlatMap: THREE.CanvasTexture;
  woodSlatBump: THREE.CanvasTexture;
  concreteWallMap: THREE.CanvasTexture;
  goalNetMap: THREE.CanvasTexture;
  scoreboardMap: THREE.CanvasTexture;
  scoreboardCtx: CanvasRenderingContext2D;
  ribbonBannerMap: THREE.CanvasTexture;
  ballMap: THREE.CanvasTexture;
  ballBump: THREE.CanvasTexture;
  contactShadowMap: THREE.CanvasTexture;
}

export function drawScoreboardTexture(
  sbCtx: CanvasRenderingContext2D,
  scoreboardMap: THREE.CanvasTexture,
  homeScore: number,
  awayScore: number,
  period: number,
  clockSeconds: number,
  statusLabel = 'B&B WATERPOLO',
): void {
  sbCtx.fillStyle = '#070f18';
  sbCtx.fillRect(0, 0, 1024, 384);

  const topGrad = sbCtx.createLinearGradient(0, 0, 1024, 0);
  topGrad.addColorStop(0, '#0284c7');
  topGrad.addColorStop(0.5, '#38bdf8');
  topGrad.addColorStop(1, '#0284c7');
  sbCtx.fillStyle = topGrad;
  sbCtx.fillRect(0, 0, 1024, 14);
  sbCtx.fillRect(0, 370, 1024, 14);

  sbCtx.strokeStyle = 'rgba(56, 189, 248, 0.25)';
  sbCtx.lineWidth = 2;
  sbCtx.beginPath();
  sbCtx.moveTo(310, 74);
  sbCtx.lineTo(310, 322);
  sbCtx.moveTo(714, 74);
  sbCtx.lineTo(714, 322);
  sbCtx.stroke();

  sbCtx.fillStyle = '#e2f1ff';
  sbCtx.font = '700 42px "Barlow Condensed", Arial, sans-serif';
  sbCtx.textAlign = 'center';
  sbCtx.fillText(statusLabel, 512, 60);

  sbCtx.fillStyle = '#93c5fd';
  sbCtx.font = '600 32px "Barlow Condensed", Arial, sans-serif';
  sbCtx.fillText('HOME BLUE', 160, 128);
  sbCtx.fillStyle = '#f8fafc';
  sbCtx.font = '700 132px "JetBrains Mono", monospace';
  sbCtx.fillText(String(homeScore), 160, 268);

  const whole = Math.max(0, Math.floor(clockSeconds));
  const mins = String(Math.floor(whole / 60)).padStart(2, '0');
  const secs = String(whole % 60).padStart(2, '0');

  sbCtx.fillStyle = '#38bdf8';
  sbCtx.font = '600 28px "Barlow Condensed", Arial, sans-serif';
  sbCtx.fillText(`PERIOD ${period}`, 512, 124);
  sbCtx.fillStyle = '#facc15';
  sbCtx.font = '700 108px "JetBrains Mono", monospace';
  sbCtx.fillText(`${mins}:${secs}`, 512, 244);
  sbCtx.fillStyle = '#94a3b8';
  sbCtx.font = '600 24px "Plus Jakarta Sans", Arial, sans-serif';
  sbCtx.fillText('WORLD AQUATICS 25m × 20m', 512, 314);

  sbCtx.fillStyle = '#fda4af';
  sbCtx.font = '600 32px "Barlow Condensed", Arial, sans-serif';
  sbCtx.fillText('AWAY RED', 864, 128);
  sbCtx.fillStyle = '#f8fafc';
  sbCtx.font = '700 132px "JetBrains Mono", monospace';
  sbCtx.fillText(String(awayScore), 864, 268);

  sbCtx.fillStyle = 'rgba(0,0,0,0.18)';
  for (let y = 0; y < 384; y += 6) {
    sbCtx.fillRect(0, y, 1024, 1.5);
  }

  scoreboardMap.needsUpdate = true;
}

function createCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not acquire 2D canvas context for procedural texture generation.');
  }
  return [canvas, ctx];
}

function seededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function configureTexture(
  canvas: HTMLCanvasElement,
  registry: ResourceRegistry,
  maxAnisotropy: number,
  options: {
    srgb?: boolean;
    repeatX?: number;
    repeatY?: number;
    wrap?: THREE.Wrapping;
  } = {},
): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = options.srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  texture.wrapS = options.wrap ?? THREE.RepeatWrapping;
  texture.wrapT = options.wrap ?? THREE.RepeatWrapping;
  if (options.repeatX !== undefined || options.repeatY !== undefined) {
    texture.repeat.set(options.repeatX ?? 1, options.repeatY ?? 1);
  }
  texture.anisotropy = maxAnisotropy;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return registry.trackTexture(texture);
}

export function generateProceduralTextures(
  registry: ResourceRegistry,
  maxAnisotropy: number,
): ProceduralTextureSet {
  // 1. Ceramic pool basin mosaic tile albedo + bump (white-aqua championship tiles)
  const [poolCanvas, pCtx] = createCanvas(512, 512);
  const [poolBumpCanvas, pbCtx] = createCanvas(512, 512);
  const randPool = seededRandom(104729);
  const tileCells = 8;
  const cellSize = 512 / tileCells;

  pCtx.fillStyle = '#c5dbe7';
  pCtx.fillRect(0, 0, 512, 512);
  pbCtx.fillStyle = '#4a4a4a';
  pbCtx.fillRect(0, 0, 512, 512);

  for (let row = 0; row < tileCells; row++) {
    for (let col = 0; col < tileCells; col++) {
      const shade = randPool();
      const r = Math.round(218 + shade * 24);
      const g = Math.round(238 + shade * 14);
      const b = Math.round(246 + shade * 9);
      const pad = 3;
      const x = col * cellSize + pad;
      const y = row * cellSize + pad;
      const size = cellSize - pad * 2;

      pCtx.fillStyle = `rgb(${r},${g},${b})`;
      pCtx.fillRect(x, y, size, size);

      // Subtle glossy corner highlight
      pCtx.fillStyle = 'rgba(255,255,255,0.16)';
      pCtx.fillRect(x, y, size, 4);

      const bumpVal = Math.round(210 + shade * 35);
      pbCtx.fillStyle = `rgb(${bumpVal},${bumpVal},${bumpVal})`;
      pbCtx.fillRect(x, y, size, size);
    }
  }

  const poolTileMap = configureTexture(poolCanvas, registry, maxAnisotropy, {
    srgb: true,
    repeatX: 16,
    repeatY: 10,
  });
  const poolTileBump = configureTexture(poolBumpCanvas, registry, maxAnisotropy, {
    srgb: false,
    repeatX: 16,
    repeatY: 10,
  });

  // 2. Anti-slip pool deck stone tile albedo + roughness
  const [deckCanvas, dCtx] = createCanvas(512, 512);
  const [deckRoughCanvas, drCtx] = createCanvas(512, 512);
  const randDeck = seededRandom(55901);

  dCtx.fillStyle = '#7f8b96';
  dCtx.fillRect(0, 0, 512, 512);
  drCtx.fillStyle = '#888888';
  drCtx.fillRect(0, 0, 512, 512);

  const deckGrid = 4;
  const dSize = 512 / deckGrid;
  for (let row = 0; row < deckGrid; row++) {
    for (let col = 0; col < deckGrid; col++) {
      const v = randDeck();
      const base = Math.round(168 + v * 20);
      const pad = 3;
      const x = col * dSize + pad;
      const y = row * dSize + pad;
      dCtx.fillStyle = `rgb(${base - 4},${base},${base + 6})`;
      dCtx.fillRect(x, y, dSize - pad * 2, dSize - pad * 2);

      // Anti-slip mineral speckles
      for (let s = 0; s < 55; s++) {
        const sx = x + randDeck() * (dSize - pad * 2);
        const sy = y + randDeck() * (dSize - pad * 2);
        const light = randDeck() > 0.5;
        dCtx.fillStyle = light ? 'rgba(255,255,255,0.12)' : 'rgba(15,23,42,0.08)';
        dCtx.fillRect(sx, sy, 2, 2);
      }

      // Damp ceramic pool deck roughness variation
      const rVal = Math.round(132 + v * 58);
      drCtx.fillStyle = `rgb(${rVal},${rVal},${rVal})`;
      drCtx.fillRect(x, y, dSize - pad * 2, dSize - pad * 2);
    }
  }

  const deckTileMap = configureTexture(deckCanvas, registry, maxAnisotropy, {
    srgb: true,
    repeatX: 20,
    repeatY: 14,
  });
  const deckTileRoughness = configureTexture(deckRoughCanvas, registry, maxAnisotropy, {
    srgb: false,
    repeatX: 20,
    repeatY: 14,
  });

  // 3. Overflow gutter slotted drainage grate
  const [grateCanvas, gCtx] = createCanvas(256, 256);
  gCtx.fillStyle = '#1e2c3a';
  gCtx.fillRect(0, 0, 256, 256);
  const slotCount = 12;
  const slotStep = 256 / slotCount;
  for (let i = 0; i < slotCount; i++) {
    gCtx.fillStyle = '#e5eef5';
    gCtx.fillRect(0, i * slotStep + 4, 256, slotStep - 9);
    gCtx.fillStyle = 'rgba(255,255,255,0.45)';
    gCtx.fillRect(0, i * slotStep + 4, 256, 2);
  }
  // Longitudinal tie ribs
  gCtx.fillStyle = '#d3dee8';
  gCtx.fillRect(36, 0, 14, 256);
  gCtx.fillRect(121, 0, 14, 256);
  gCtx.fillRect(206, 0, 14, 256);

  const gutterGrateMap = configureTexture(grateCanvas, registry, maxAnisotropy, {
    srgb: true,
    repeatX: 28,
    repeatY: 1,
  });

  // 4. Acoustic warm architectural wood slats for upper arena walls
  const [woodCanvas, wCtx] = createCanvas(512, 512);
  const [woodBumpCanvas, wbCtx] = createCanvas(512, 512);
  const randWood = seededRandom(88123);

  wCtx.fillStyle = '#161b22';
  wCtx.fillRect(0, 0, 512, 512);
  wbCtx.fillStyle = '#202020';
  wbCtx.fillRect(0, 0, 512, 512);

  const slatCount = 16;
  const slatStep = 512 / slatCount;
  for (let i = 0; i < slatCount; i++) {
    const shade = randWood();
    const r = Math.round(138 + shade * 32);
    const g = Math.round(92 + shade * 24);
    const b = Math.round(54 + shade * 16);
    const x = i * slatStep + 3;
    const width = slatStep - 6;

    const grad = wCtx.createLinearGradient(x, 0, x + width, 0);
    grad.addColorStop(0, `rgb(${r - 18},${g - 14},${b - 10})`);
    grad.addColorStop(0.5, `rgb(${r},${g},${b})`);
    grad.addColorStop(1, `rgb(${r - 22},${g - 16},${b - 12})`);
    wCtx.fillStyle = grad;
    wCtx.fillRect(x, 0, width, 512);

    // Subtle vertical wood grain streaks
    for (let gLine = 0; gLine < 5; gLine++) {
      const gx = x + randWood() * width;
      wCtx.fillStyle = 'rgba(42, 24, 12, 0.14)';
      wCtx.fillRect(gx, 0, 1.5, 512);
    }

    wbCtx.fillStyle = '#dadada';
    wbCtx.fillRect(x, 0, width, 512);
  }

  const woodSlatMap = configureTexture(woodCanvas, registry, maxAnisotropy, {
    srgb: true,
    repeatX: 14,
    repeatY: 2,
  });
  const woodSlatBump = configureTexture(woodBumpCanvas, registry, maxAnisotropy, {
    srgb: false,
    repeatX: 14,
    repeatY: 2,
  });

  // 5. Architectural dark slate concrete wall texture
  const [concCanvas, cCtx] = createCanvas(512, 512);
  const randConc = seededRandom(33409);
  cCtx.fillStyle = '#1f2933';
  cCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 400; i++) {
    const x = randConc() * 512;
    const y = randConc() * 512;
    const w = 8 + randConc() * 56;
    const h = 8 + randConc() * 56;
    const alpha = 0.025 + randConc() * 0.04;
    cCtx.fillStyle = randConc() > 0.5 ? `rgba(255,255,255,${alpha})` : `rgba(0,0,0,${alpha * 1.4})`;
    cCtx.fillRect(x, y, w, h);
  }
  cCtx.strokeStyle = 'rgba(10,16,24,0.45)';
  cCtx.lineWidth = 2;
  cCtx.strokeRect(0, 0, 256, 256);
  cCtx.strokeRect(256, 0, 256, 256);
  cCtx.strokeRect(0, 256, 256, 256);
  cCtx.strokeRect(256, 256, 256, 256);

  const concreteWallMap = configureTexture(concCanvas, registry, maxAnisotropy, {
    srgb: true,
    repeatX: 8,
    repeatY: 3,
  });

  // 6. Woven diamond goal net texture (transparent alpha cutouts)
  const [netCanvas, nCtx] = createCanvas(256, 256);
  nCtx.clearRect(0, 0, 256, 256);
  nCtx.strokeStyle = 'rgba(248, 250, 252, 0.96)';
  nCtx.lineWidth = 7;
  nCtx.lineCap = 'round';
  const step = 32;
  for (let i = -256; i <= 512; i += step) {
    nCtx.beginPath();
    nCtx.moveTo(i, 0);
    nCtx.lineTo(i + 256, 256);
    nCtx.stroke();

    nCtx.beginPath();
    nCtx.moveTo(i + 256, 0);
    nCtx.lineTo(i, 256);
    nCtx.stroke();
  }
  // Subtle knot dots at intersections
  nCtx.fillStyle = '#ffffff';
  for (let x = 0; x <= 256; x += step) {
    for (let y = 0; y <= 256; y += step) {
      nCtx.beginPath();
      nCtx.arc(x, y, 4.2, 0, Math.PI * 2);
      nCtx.fill();
    }
  }
  const goalNetMap = configureTexture(netCanvas, registry, maxAnisotropy, {
    srgb: true,
    repeatX: 4,
    repeatY: 2,
  });

  // 7. Championship suspended LED scoreboard texture (live-updated during matches)
  const [sbCanvas, sbCtx] = createCanvas(1024, 384);
  const scoreboardMap = configureTexture(sbCanvas, registry, maxAnisotropy, {
    srgb: true,
    wrap: THREE.ClampToEdgeWrapping,
  });
  drawScoreboardTexture(sbCtx, scoreboardMap, 0, 0, 1, 480);

  // 8. Courtside LED ribbon banner texture
  const [ribCanvas, rbCtx] = createCanvas(1024, 128);
  rbCtx.fillStyle = '#071c2e';
  rbCtx.fillRect(0, 0, 1024, 128);
  rbCtx.fillStyle = '#0ea5e9';
  rbCtx.fillRect(0, 0, 1024, 8);
  rbCtx.fillRect(0, 120, 1024, 8);

  rbCtx.textAlign = 'center';
  rbCtx.textBaseline = 'middle';
  rbCtx.font = '800 62px "Barlow Condensed", Arial, sans-serif';
  rbCtx.fillStyle = '#f8fafc';
  rbCtx.fillText('B&B WATERPOLO', 256, 66);
  rbCtx.fillStyle = '#38bdf8';
  rbCtx.fillText('•', 512, 64);
  rbCtx.fillStyle = '#f8fafc';
  rbCtx.fillText('CHAMPIONSHIP ARENA', 768, 66);

  const ribbonBannerMap = configureTexture(ribCanvas, registry, maxAnisotropy, {
    srgb: true,
    repeatX: 3,
    repeatY: 1,
  });

  // 9. Championship water polo ball texture (yellow high-grip rubber panels)
  const [ballCanvas, bCtx] = createCanvas(512, 256);
  const [ballBumpCanvas, bbCtx] = createCanvas(512, 256);
  const randBall = seededRandom(7731);

  bCtx.fillStyle = '#facc15';
  bCtx.fillRect(0, 0, 512, 256);
  bbCtx.fillStyle = '#909090';
  bbCtx.fillRect(0, 0, 512, 256);

  // Subtle grip dimples
  for (let i = 0; i < 1600; i++) {
    const x = randBall() * 512;
    const y = randBall() * 256;
    bbCtx.fillStyle = randBall() > 0.5 ? '#c4c4c4' : '#656565';
    bbCtx.fillRect(x, y, 2, 2);
  }

  // Deep seam grooves (classic water polo 3-band pattern)
  bCtx.fillStyle = '#0f172a';
  bbCtx.fillStyle = '#202020';
  for (const bandY of [64, 128, 192]) {
    bCtx.fillRect(0, bandY - 3, 512, 6);
    bbCtx.fillRect(0, bandY - 4, 512, 8);
  }
  for (const bandX of [0, 128, 256, 384]) {
    bCtx.fillRect(bandX - 3, 0, 6, 256);
    bbCtx.fillRect(bandX - 4, 0, 8, 256);
  }
  // Accent aqua/navy stripes for official match look
  bCtx.fillStyle = '#0284c7';
  bCtx.fillRect(0, 118, 512, 6);
  bCtx.fillStyle = '#e11d48';
  bCtx.fillRect(0, 132, 512, 6);

  const ballMap = configureTexture(ballCanvas, registry, maxAnisotropy, {
    srgb: true,
    wrap: THREE.RepeatWrapping,
  });
  const ballBump = configureTexture(ballBumpCanvas, registry, maxAnisotropy, {
    srgb: false,
    wrap: THREE.RepeatWrapping,
  });

  // 10. Soft radial contact shadow decal
  const [shadowCanvas, sCtx] = createCanvas(256, 256);
  const sGrad = sCtx.createRadialGradient(128, 128, 12, 128, 128, 124);
  sGrad.addColorStop(0, 'rgba(3, 10, 18, 0.55)');
  sGrad.addColorStop(0.55, 'rgba(3, 10, 18, 0.22)');
  sGrad.addColorStop(1, 'rgba(3, 10, 18, 0)');
  sCtx.fillStyle = sGrad;
  sCtx.fillRect(0, 0, 256, 256);
  const contactShadowMap = configureTexture(shadowCanvas, registry, maxAnisotropy, {
    srgb: true,
    wrap: THREE.ClampToEdgeWrapping,
  });

  return {
    poolTileMap,
    poolTileBump,
    deckTileMap,
    deckTileRoughness,
    gutterGrateMap,
    woodSlatMap,
    woodSlatBump,
    concreteWallMap,
    goalNetMap,
    scoreboardMap,
    scoreboardCtx: sbCtx,
    ribbonBannerMap,
    ballMap,
    ballBump,
    contactShadowMap,
  };
}
