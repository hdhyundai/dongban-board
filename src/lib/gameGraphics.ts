/**
 * Shared Procedural HD 2D Canvas Graphics Engine for HD Hyundai Samho Shipyard Arcade.
 * Provides cached offscreen metallic/concrete/marine patterns, realistic vessel & crane rendering,
 * volumetric lighting, layered ocean caustics, and tactile industrial shading at 60fps.
 */

const patternCache = new Map<string, CanvasPattern | null>();

function createOffscreen(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  return [c, ctx];
}

// Deterministic pseudo-random for crisp repeatable procedural textures
function hash2d(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

/** Brushed shipbuilding steel plate texture with fine grain and welded panel seams */
export function getSteelPattern(
  ctx: CanvasRenderingContext2D,
  tone: 'dark' | 'mid' | 'light' | 'navy' = 'mid'
): CanvasPattern | null {
  const key = `steel_${tone}`;
  if (patternCache.has(key)) return patternCache.get(key) ?? null;
  const created = createOffscreen(128, 128);
  if (!created) return null;
  const [canvas, pctx] = created;

  const palettes = {
    dark: { base: '#1e293b', streakHi: 'rgba(148,163,184,0.065)', streakLo: 'rgba(2,6,23,0.16)', seam: 'rgba(15,23,42,0.45)', bevel: 'rgba(226,232,240,0.06)' },
    mid: { base: '#334155', streakHi: 'rgba(226,232,240,0.08)', streakLo: 'rgba(15,23,42,0.14)', seam: 'rgba(15,23,42,0.38)', bevel: 'rgba(241,245,249,0.09)' },
    light: { base: '#64748b', streakHi: 'rgba(255,255,255,0.12)', streakLo: 'rgba(15,23,42,0.11)', seam: 'rgba(30,41,59,0.3)', bevel: 'rgba(255,255,255,0.14)' },
    navy: { base: '#14294a', streakHi: 'rgba(147,197,253,0.08)', streakLo: 'rgba(2,6,23,0.2)', seam: 'rgba(7,15,30,0.45)', bevel: 'rgba(191,219,254,0.08)' },
  }[tone];

  pctx.fillStyle = palettes.base;
  pctx.fillRect(0, 0, 128, 128);

  // Horizontal brushed steel micro-grain
  for (let y = 0; y < 128; y += 2) {
    const r = hash2d(y, 13);
    pctx.fillStyle = r > 0.5 ? palettes.streakHi : palettes.streakLo;
    const xStart = Math.floor(hash2d(y, 7) * 40);
    const len = 48 + Math.floor(hash2d(y, 29) * 80);
    pctx.fillRect(xStart, y, len, 1);
    if (xStart + len > 128) {
      pctx.fillRect(0, y, xStart + len - 128, 1);
    }
  }

  // Subtle welded steel plate seam & highlight
  pctx.strokeStyle = palettes.seam;
  pctx.lineWidth = 1;
  pctx.beginPath();
  pctx.moveTo(0, 64.5);
  pctx.lineTo(128, 64.5);
  pctx.moveTo(64.5, 0);
  pctx.lineTo(64.5, 64);
  pctx.moveTo(0.5, 64);
  pctx.lineTo(0.5, 128);
  pctx.stroke();

  pctx.strokeStyle = palettes.bevel;
  pctx.beginPath();
  pctx.moveTo(0, 65.5);
  pctx.lineTo(128, 65.5);
  pctx.stroke();

  // Micro rivets near plate seams
  const rivetCoords = [
    [6, 58], [58, 58], [70, 58], [122, 58],
    [6, 71], [58, 71], [70, 71], [122, 71],
  ];
  for (const [rx, ry] of rivetCoords) {
    pctx.fillStyle = palettes.seam;
    pctx.beginPath();
    pctx.arc(rx, ry, 1.3, 0, Math.PI * 2);
    pctx.fill();
    pctx.fillStyle = palettes.bevel;
    pctx.beginPath();
    pctx.arc(rx - 0.4, ry - 0.4, 0.7, 0, Math.PI * 2);
    pctx.fill();
  }

  const pat = ctx.createPattern(canvas, 'repeat');
  patternCache.set(key, pat);
  return pat;
}

/** Marine engine-room anti-slip diamond plate steel pattern */
export function getDiamondPlatePattern(ctx: CanvasRenderingContext2D): CanvasPattern | null {
  const key = 'diamond_plate';
  if (patternCache.has(key)) return patternCache.get(key) ?? null;
  const created = createOffscreen(48, 48);
  if (!created) return null;
  const [canvas, pctx] = created;

  pctx.fillStyle = '#0f172a';
  pctx.fillRect(0, 0, 48, 48);

  const drawLug = (cx: number, cy: number, angle: number) => {
    pctx.save();
    pctx.translate(cx, cy);
    pctx.rotate(angle);
    pctx.fillStyle = 'rgba(2, 6, 23, 0.7)';
    pctx.beginPath();
    pctx.ellipse(0.7, 1.1, 5.2, 1.8, 0, 0, Math.PI * 2);
    pctx.fill();
    pctx.fillStyle = 'rgba(148, 163, 184, 0.2)';
    pctx.beginPath();
    pctx.ellipse(0, 0, 5, 1.6, 0, 0, Math.PI * 2);
    pctx.fill();
    pctx.fillStyle = 'rgba(226, 232, 240, 0.16)';
    pctx.beginPath();
    pctx.ellipse(-0.6, -0.4, 3.2, 0.7, 0, 0, Math.PI * 2);
    pctx.fill();
    pctx.restore();
  };

  drawLug(12, 12, Math.PI / 4);
  drawLug(36, 12, -Math.PI / 4);
  drawLug(12, 36, -Math.PI / 4);
  drawLug(36, 36, Math.PI / 4);

  const pat = ctx.createPattern(canvas, 'repeat');
  patternCache.set(key, pat);
  return pat;
}

/** Weathered marine drydock / quay apron concrete texture */
export function getConcretePattern(ctx: CanvasRenderingContext2D, tone: 'light' | 'dark' = 'dark'): CanvasPattern | null {
  const key = `concrete_${tone}`;
  if (patternCache.has(key)) return patternCache.get(key) ?? null;
  const created = createOffscreen(96, 96);
  if (!created) return null;
  const [canvas, pctx] = created;

  pctx.fillStyle = tone === 'dark' ? '#334155' : '#64748b';
  pctx.fillRect(0, 0, 96, 96);

  for (let i = 0; i < 240; i++) {
    const x = Math.floor(hash2d(i, 3) * 96);
    const y = Math.floor(hash2d(i, 19) * 96);
    const s = 1 + Math.floor(hash2d(i, 41) * 2);
    pctx.fillStyle = hash2d(i, 71) > 0.5 ? 'rgba(255,255,255,0.055)' : 'rgba(15,23,42,0.11)';
    pctx.fillRect(x, y, s, s);
  }

  pctx.strokeStyle = 'rgba(15,23,42,0.24)';
  pctx.lineWidth = 1;
  pctx.strokeRect(0.5, 0.5, 95, 95);
  pctx.strokeStyle = 'rgba(255,255,255,0.05)';
  pctx.beginPath();
  pctx.moveTo(1.5, 94.5);
  pctx.lineTo(1.5, 1.5);
  pctx.lineTo(94.5, 1.5);
  pctx.stroke();

  const pat = ctx.createPattern(canvas, 'repeat');
  patternCache.set(key, pat);
  return pat;
}

/** LNG Mark-III stainless-steel corrugated membrane wall pattern */
export function getCorrugatedInvarPattern(ctx: CanvasRenderingContext2D): CanvasPattern | null {
  const key = 'lng_invar';
  if (patternCache.has(key)) return patternCache.get(key) ?? null;
  const created = createOffscreen(64, 64);
  if (!created) return null;
  const [canvas, pctx] = created;

  // Cold stainless metallic base
  const baseGrad = pctx.createLinearGradient(0, 0, 64, 64);
  baseGrad.addColorStop(0, '#0f2035');
  baseGrad.addColorStop(0.5, '#152c47');
  baseGrad.addColorStop(1, '#0c1b2e');
  pctx.fillStyle = baseGrad;
  pctx.fillRect(0, 0, 64, 64);

  // Vertical corrugation ridge
  const vGrad = pctx.createLinearGradient(25, 0, 39, 0);
  vGrad.addColorStop(0, 'rgba(6, 15, 28, 0.55)');
  vGrad.addColorStop(0.32, 'rgba(125, 211, 252, 0.17)');
  vGrad.addColorStop(0.5, 'rgba(224, 242, 254, 0.24)');
  vGrad.addColorStop(0.68, 'rgba(56, 189, 248, 0.12)');
  vGrad.addColorStop(1, 'rgba(6, 15, 28, 0.6)');
  pctx.fillStyle = vGrad;
  pctx.fillRect(25, 0, 14, 64);

  // Horizontal corrugation ridge
  const hGrad = pctx.createLinearGradient(0, 25, 0, 39);
  hGrad.addColorStop(0, 'rgba(6, 15, 28, 0.55)');
  hGrad.addColorStop(0.32, 'rgba(125, 211, 252, 0.16)');
  hGrad.addColorStop(0.5, 'rgba(224, 242, 254, 0.22)');
  hGrad.addColorStop(0.68, 'rgba(56, 189, 248, 0.1)');
  hGrad.addColorStop(1, 'rgba(6, 15, 28, 0.6)');
  pctx.fillStyle = hGrad;
  pctx.fillRect(0, 25, 64, 14);

  // Knot intersection specular highlight
  const knot = pctx.createRadialGradient(31, 31, 1, 32, 32, 9);
  knot.addColorStop(0, 'rgba(240, 249, 255, 0.34)');
  knot.addColorStop(0.55, 'rgba(56, 189, 248, 0.12)');
  knot.addColorStop(1, 'rgba(6, 15, 28, 0)');
  pctx.fillStyle = knot;
  pctx.beginPath();
  pctx.arc(32, 32, 9, 0, Math.PI * 2);
  pctx.fill();

  const pat = ctx.createPattern(canvas, 'repeat');
  patternCache.set(key, pat);
  return pat;
}

/** Rich multi-layered maritime ocean surface with swells, caustics & specular glints */
export function drawOceanSurface(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  time: number,
  opts: {
    scrollY?: number;
    scrollX?: number;
    style?: 'deep' | 'harbor' | 'underwater';
    waveAmp?: number;
  } = {}
): void {
  const { scrollY = 0, scrollX = 0, style = 'deep', waveAmp = 1 } = opts;

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  if (style === 'deep') {
    grad.addColorStop(0, '#041428');
    grad.addColorStop(0.38, '#082647');
    grad.addColorStop(0.75, '#0b355e');
    grad.addColorStop(1, '#07223f');
  } else if (style === 'harbor') {
    grad.addColorStop(0, '#071b30');
    grad.addColorStop(0.5, '#0b2d4b');
    grad.addColorStop(1, '#08233d');
  } else {
    grad.addColorStop(0, '#051f33');
    grad.addColorStop(0.45, '#072b42');
    grad.addColorStop(1, '#031320');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Soft deep-water bathymetry & overhead light pool
  const lightPool = ctx.createRadialGradient(w * 0.5, h * 0.32, 20, w * 0.5, h * 0.45, Math.max(w, h) * 0.78);
  lightPool.addColorStop(0, style === 'underwater' ? 'rgba(56, 189, 248, 0.16)' : 'rgba(56, 189, 248, 0.12)');
  lightPool.addColorStop(0.55, 'rgba(14, 116, 144, 0.05)');
  lightPool.addColorStop(1, 'rgba(2, 6, 23, 0.25)');
  ctx.fillStyle = lightPool;
  ctx.fillRect(0, 0, w, h);

  // Layered rolling ocean swells
  const bandStep = 34;
  const offsetY = ((scrollY % bandStep) + bandStep) % bandStep;
  ctx.save();
  for (let y = -bandStep + offsetY; y < h + bandStep; y += bandStep) {
    const rowIdx = Math.round((y - scrollY) / bandStep);
    const phase = time * 1.45 + rowIdx * 0.85;
    // Shadow trough
    ctx.beginPath();
    ctx.moveTo(0, y);
    for (let x = 0; x <= w; x += 28) {
      const wy = y + Math.sin(x * 0.017 + phase + scrollX * 0.01) * (4.2 * waveAmp);
      ctx.lineTo(x, wy);
    }
    ctx.strokeStyle = 'rgba(2, 12, 27, 0.24)';
    ctx.lineWidth = 5;
    ctx.stroke();

    // Specular crest highlight
    ctx.beginPath();
    ctx.moveTo(0, y - 2);
    for (let x = 0; x <= w; x += 28) {
      const wy = y - 2 + Math.sin(x * 0.017 + phase + scrollX * 0.01) * (4.2 * waveAmp);
      ctx.lineTo(x, wy);
    }
    ctx.strokeStyle = style === 'underwater' ? 'rgba(125, 211, 252, 0.14)' : 'rgba(147, 197, 253, 0.14)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }

  // Sparkling sunlight / floodlight water glints
  const glintCount = 18;
  for (let i = 0; i < glintCount; i++) {
    const gx = ((hash2d(i, 5) * w + scrollX * 0.5 + Math.sin(time * 0.7 + i) * 18) % w + w) % w;
    const gy = ((hash2d(i, 17) * h + scrollY * 0.85) % h + h) % h;
    const shimmer = 0.5 + 0.5 * Math.sin(time * 3.1 + i * 2.1);
    const len = 10 + shimmer * 16;
    ctx.strokeStyle = `rgba(224, 242, 254, ${(0.06 + shimmer * 0.18).toFixed(3)})`;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(gx - len * 0.5, gy);
    ctx.lineTo(gx + len * 0.5, gy);
    ctx.stroke();
  }
  ctx.restore();
}

/** Atmospheric HD Hyundai Samho Yeongam shipyard twilight skyline with Goliath cranes & floodlights */
export function drawShipyardSkyline(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  groundY: number,
  time: number,
  opts: { theme?: 'twilight' | 'dusk' | 'night' } = {}
): void {
  const theme = opts.theme ?? 'twilight';

  // Sky gradient
  const sky = ctx.createLinearGradient(0, 0, 0, groundY);
  if (theme === 'dusk') {
    sky.addColorStop(0, '#071326');
    sky.addColorStop(0.42, '#102544');
    sky.addColorStop(0.76, '#1f3b5c');
    sky.addColorStop(0.92, '#453d56');
    sky.addColorStop(1, '#7c4d3e');
  } else if (theme === 'night') {
    sky.addColorStop(0, '#040914');
    sky.addColorStop(0.55, '#0b182d');
    sky.addColorStop(1, '#152b47');
  } else {
    sky.addColorStop(0, '#061124');
    sky.addColorStop(0.45, '#0e2444');
    sky.addColorStop(0.82, '#1a3a61');
    sky.addColorStop(1, '#2d4c6e');
  }
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, groundY);

  // Subtle stars / dusk haze
  ctx.save();
  for (let i = 0; i < 24; i++) {
    const sx = hash2d(i, 11) * w;
    const sy = hash2d(i, 23) * (groundY * 0.52);
    const tw = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(time * 1.8 + i * 3.3));
    ctx.fillStyle = `rgba(226, 232, 240, ${(tw * 0.5).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(sx, sy, i % 4 === 0 ? 1.3 : 0.85, 0, Math.PI * 2);
    ctx.fill();
  }

  // Soft horizon glow behind shipyard
  const hGlow = ctx.createRadialGradient(w * 0.52, groundY, 10, w * 0.52, groundY, w * 0.65);
  hGlow.addColorStop(0, theme === 'dusk' ? 'rgba(251, 146, 60, 0.24)' : 'rgba(56, 189, 248, 0.16)');
  hGlow.addColorStop(0.6, 'rgba(30, 64, 175, 0.08)');
  hGlow.addColorStop(1, 'rgba(15, 23, 42, 0)');
  ctx.fillStyle = hGlow;
  ctx.fillRect(0, groundY * 0.35, w, groundY * 0.65);

  // Distant Yeongam mountain ridge
  ctx.fillStyle = 'rgba(9, 20, 38, 0.65)';
  ctx.beginPath();
  ctx.moveTo(0, groundY);
  ctx.lineTo(0, groundY - 46);
  ctx.quadraticCurveTo(w * 0.22, groundY - 76, w * 0.48, groundY - 52);
  ctx.quadraticCurveTo(w * 0.74, groundY - 32, w, groundY - 62);
  ctx.lineTo(w, groundY);
  ctx.closePath();
  ctx.fill();

  // Background shipyard assembly halls & drydock silhouette
  ctx.fillStyle = '#0c1b33';
  const buildings = [
    [0.03, 0.16, 36],
    [0.21, 0.13, 28],
    [0.64, 0.18, 34],
    [0.84, 0.14, 42],
  ];
  for (const [bxRatio, bwRatio, bh] of buildings) {
    const bx = w * bxRatio;
    const bw = w * bwRatio;
    ctx.fillRect(bx, groundY - bh, bw, bh);
    // Warm lit factory bay windows
    ctx.fillStyle = 'rgba(253, 224, 71, 0.22)';
    for (let wx = bx + 6; wx < bx + bw - 8; wx += 11) {
      ctx.fillRect(wx, groundY - bh + 9, 5, 4);
      ctx.fillRect(wx, groundY - bh + 18, 5, 4);
    }
    ctx.fillStyle = '#0c1b33';
  }

  // Iconic HD Hyundai Samho Goliath Portal Cranes in background
  const drawBgGoliath = (cx: number, span: number, craneH: number, alpha: number) => {
    ctx.save();
    ctx.globalAlpha = alpha;
    const topY = groundY - craneH;
    // Double A-frame legs (blue/white)
    ctx.strokeStyle = '#1d4ed8';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(cx - span * 0.44, groundY);
    ctx.lineTo(cx - span * 0.34, topY + 10);
    ctx.moveTo(cx - span * 0.24, groundY);
    ctx.lineTo(cx - span * 0.34, topY + 10);
    ctx.moveTo(cx + span * 0.44, groundY);
    ctx.lineTo(cx + span * 0.34, topY + 10);
    ctx.moveTo(cx + span * 0.24, groundY);
    ctx.lineTo(cx + span * 0.34, topY + 10);
    ctx.stroke();

    // Main horizontal box girder (HD Hyundai Samho signature blue-white)
    ctx.fillStyle = '#1e3a8a';
    ctx.fillRect(cx - span * 0.5, topY, span, 12);
    ctx.fillStyle = 'rgba(241, 245, 249, 0.85)';
    ctx.fillRect(cx - span * 0.48, topY + 2, span * 0.96, 3);
    // Green accent stripe
    ctx.fillStyle = '#10b981';
    ctx.fillRect(cx - span * 0.14, topY + 6, span * 0.28, 3);

    // Blinking red aviation obstruction lights on top
    const blink = 0.45 + 0.55 * Math.sin(time * 2.6 + cx * 0.05);
    ctx.fillStyle = `rgba(248, 113, 113, ${blink.toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(cx - span * 0.48, topY - 3, 2.2, 0, Math.PI * 2);
    ctx.arc(cx + span * 0.48, topY - 3, 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  drawBgGoliath(w * 0.22, Math.min(180, w * 0.34), Math.min(135, groundY * 0.36), 0.46);
  drawBgGoliath(w * 0.79, Math.min(200, w * 0.38), Math.min(155, groundY * 0.42), 0.55);

  // Volumetric dockyard floodlight towers
  const towers = [w * 0.09, w * 0.91];
  for (const tx of towers) {
    const topY = groundY - Math.min(120, groundY * 0.32);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.32)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(tx, groundY);
    ctx.lineTo(tx, topY);
    ctx.stroke();

    // Floodlight cone
    const cone = ctx.createRadialGradient(tx, topY, 2, tx, topY + 45, 130);
    cone.addColorStop(0, 'rgba(254, 249, 195, 0.38)');
    cone.addColorStop(0.25, 'rgba(186, 230, 253, 0.12)');
    cone.addColorStop(1, 'rgba(186, 230, 253, 0)');
    ctx.fillStyle = cone;
    ctx.beginPath();
    ctx.arc(tx, topY, 130, 0, Math.PI * 2);
    ctx.fill();

    // Bright lamp head
    ctx.fillStyle = '#fef9c3';
    ctx.fillRect(tx - 5, topY - 2, 10, 3);
  }
  ctx.restore();
}

/** High-detail top-down HD Hyundai Samho Vessel (LNG Carrier / VLCC / Container) facing -Y */
export function drawDetailedShipTopDown(
  ctx: CanvasRenderingContext2D,
  opts: {
    length: number;
    beam: number;
    type?: 'lng' | 'vlcc' | 'container';
    hullColor?: string;
    deckColor?: string;
    time?: number;
    speedRatio?: number;
    shieldGlow?: boolean;
  }
): void {
  const {
    length,
    beam,
    type = 'lng',
    hullColor = '#0c1c30',
    deckColor = type === 'vlcc' ? '#7c2d12' : '#1e3a5f',
    time = 0,
    speedRatio = 0.6,
    shieldGlow = false,
  } = opts;

  const halfL = length * 0.5;
  const halfB = beam * 0.5;

  const traceHull = (scale = 1) => {
    const l = halfL * scale;
    const b = halfB * scale;
    ctx.beginPath();
    ctx.moveTo(0, -l); // Sharp flared bow stem
    ctx.bezierCurveTo(b * 0.55, -l * 0.82, b, -l * 0.48, b, -l * 0.2);
    ctx.lineTo(b, l * 0.72);
    ctx.quadraticCurveTo(b, l * 0.96, b * 0.62, l);
    ctx.lineTo(-b * 0.62, l);
    ctx.quadraticCurveTo(-b, l * 0.96, -b, l * 0.72);
    ctx.lineTo(-b, -l * 0.2);
    ctx.bezierCurveTo(-b, -l * 0.48, -b * 0.55, -l * 0.82, 0, -l);
    ctx.closePath();
  };

  ctx.save();

  // 1. Water displacement shadow & twin stern wake foam
  if (speedRatio > 0.05) {
    const wakeLen = length * (0.45 + speedRatio * 0.55);
    const wakeGrad = ctx.createLinearGradient(0, halfL * 0.85, 0, halfL + wakeLen);
    wakeGrad.addColorStop(0, `rgba(224, 242, 254, ${(0.48 * Math.min(1, speedRatio + 0.2)).toFixed(2)})`);
    wakeGrad.addColorStop(0.45, `rgba(125, 211, 252, ${(0.22 * Math.min(1, speedRatio + 0.2)).toFixed(2)})`);
    wakeGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = wakeGrad;
    ctx.beginPath();
    ctx.moveTo(-halfB * 0.52, halfL * 0.92);
    ctx.lineTo(halfB * 0.52, halfL * 0.92);
    ctx.lineTo(halfB * (1.25 + speedRatio * 0.4), halfL + wakeLen);
    ctx.lineTo(-halfB * (1.25 + speedRatio * 0.4), halfL + wakeLen);
    ctx.closePath();
    ctx.fill();

    // Bow wave V-foam
    const bowFoam = 0.35 + 0.2 * Math.sin(time * 9);
    ctx.strokeStyle = `rgba(224, 242, 254, ${(bowFoam * Math.min(1, speedRatio + 0.25)).toFixed(2)})`;
    ctx.lineWidth = Math.max(1.8, beam * 0.065);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, -halfL - 2);
    ctx.quadraticCurveTo(halfB * 0.95, -halfL * 0.55, halfB * 1.45, halfL * 0.25);
    ctx.moveTo(0, -halfL - 2);
    ctx.quadraticCurveTo(-halfB * 0.95, -halfL * 0.55, -halfB * 1.45, halfL * 0.25);
    ctx.stroke();
  }

  // Water contact shadow under hull
  ctx.save();
  ctx.translate(4, 6);
  traceHull(1.03);
  ctx.fillStyle = 'rgba(2, 8, 20, 0.52)';
  ctx.fill();
  ctx.restore();

  // 2. Anti-fouling red waterline rim
  traceHull(1.02);
  ctx.fillStyle = '#991b1b';
  ctx.fill();

  // 3. Outer steel hull with lateral 3D shading
  traceHull(1);
  const hullGrad = ctx.createLinearGradient(-halfB, 0, halfB, 0);
  hullGrad.addColorStop(0, '#0a1628');
  hullGrad.addColorStop(0.28, hullColor);
  hullGrad.addColorStop(0.5, '#1e3a5f');
  hullGrad.addColorStop(0.82, hullColor);
  hullGrad.addColorStop(1, '#070f1c');
  ctx.fillStyle = hullGrad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(203, 213, 225, 0.42)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // 4. Recessed main weather deck
  traceHull(0.88);
  const dGrad = ctx.createLinearGradient(-halfB * 0.85, -halfL, halfB * 0.85, halfL);
  dGrad.addColorStop(0, deckColor);
  dGrad.addColorStop(1, '#0f243d');
  ctx.fillStyle = dGrad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.lineWidth = 0.9;
  ctx.stroke();

  // Forecastle bow mooring deck & anchor windlass
  ctx.fillStyle = '#334155';
  ctx.beginPath();
  ctx.moveTo(0, -halfL * 0.88);
  ctx.lineTo(halfB * 0.42, -halfL * 0.64);
  ctx.lineTo(-halfB * 0.42, -halfL * 0.64);
  ctx.closePath();
  ctx.fill();
  // Anchor winch drums
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(-halfB * 0.22, -halfL * 0.72, halfB * 0.15, length * 0.045);
  ctx.fillRect(halfB * 0.07, -halfL * 0.72, halfB * 0.15, length * 0.045);

  // 5. Cargo Deck Architecture by Vessel Type
  const cargoTop = -halfL * 0.56;
  const cargoBottom = halfL * 0.46;
  const cargoSpan = cargoBottom - cargoTop;

  if (type === 'lng') {
    // 4 Prismatic Mark-III LNG Trunk Domes
    const tankCount = 4;
    const gap = cargoSpan * 0.05;
    const tankH = (cargoSpan - gap * (tankCount + 1)) / tankCount;
    const tankW = beam * 0.64;

    for (let i = 0; i < tankCount; i++) {
      const ty = cargoTop + gap + i * (tankH + gap);
      const tx = -tankW * 0.5;
      const chamfer = Math.min(tankW * 0.16, tankH * 0.24);

      // Tank shadow
      ctx.fillStyle = 'rgba(2, 6, 23, 0.45)';
      ctx.fillRect(tx + 2, ty + 2, tankW, tankH);

      // Octagonal insulated LNG tank dome
      const domeGrad = ctx.createLinearGradient(tx, ty, tx + tankW, ty + tankH);
      domeGrad.addColorStop(0, '#f8fafc');
      domeGrad.addColorStop(0.45, '#cbd5e1');
      domeGrad.addColorStop(1, '#64748b');
      ctx.fillStyle = domeGrad;
      ctx.beginPath();
      ctx.moveTo(tx + chamfer, ty);
      ctx.lineTo(tx + tankW - chamfer, ty);
      ctx.lineTo(tx + tankW, ty + chamfer);
      ctx.lineTo(tx + tankW, ty + tankH - chamfer);
      ctx.lineTo(tx + tankW - chamfer, ty + tankH);
      ctx.lineTo(tx + chamfer, ty + tankH);
      ctx.lineTo(tx, ty + tankH - chamfer);
      ctx.lineTo(tx, ty + chamfer);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.5)';
      ctx.lineWidth = 0.9;
      ctx.stroke();

      // Raised top crown panel
      ctx.fillStyle = 'rgba(255, 255, 255, 0.48)';
      ctx.fillRect(tx + chamfer * 0.9, ty + chamfer * 0.7, tankW - chamfer * 1.8, tankH * 0.34);

      // HD Hyundai eco-emerald accent band on center tanks
      if (i === 1 || i === 2) {
        ctx.fillStyle = '#059669';
        ctx.fillRect(tx + tankW * 0.18, ty + tankH * 0.48, tankW * 0.64, Math.max(1.8, tankH * 0.11));
      }
    }

    // Central cryogenic pipe-rack spine
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(-beam * 0.055, cargoTop - 3, beam * 0.11, cargoSpan + 6);
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(-beam * 0.02, cargoTop - 3, beam * 0.04, cargoSpan + 6);
  } else if (type === 'vlcc') {
    // VLCC cargo tank deck piping & manifold frames
    const pipeLines = [-0.28, -0.1, 0.1, 0.28];
    for (const pr of pipeLines) {
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.55)';
      ctx.lineWidth = Math.max(1.2, beam * 0.032);
      ctx.beginPath();
      ctx.moveTo(halfB * pr, cargoTop);
      ctx.lineTo(halfB * pr, cargoBottom);
      ctx.stroke();
    }
    // Transverse stiffening ribs & cargo hatches
    for (let i = 0; i < 6; i++) {
      const ry = cargoTop + (cargoSpan / 5.5) * i;
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.45)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-halfB * 0.72, ry);
      ctx.lineTo(halfB * 0.72, ry);
      ctx.stroke();
    }
    // Midship manifold crane
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(-halfB * 0.66, (cargoTop + cargoBottom) * 0.5 - 3, beam * 0.66, 6);
    ctx.fillStyle = '#fef3c7';
    ctx.fillRect(-halfB * 0.2, (cargoTop + cargoBottom) * 0.5 - 2, beam * 0.2, 4);
  } else {
    // Container ship stacked multi-bay ISO containers
    const colors = ['#dc2626', '#2563eb', '#059669', '#d97706', '#0284c7', '#475569'];
    const rows = 5;
    const cols = 3;
    const cellW = (beam * 0.7) / cols;
    const cellH = cargoSpan / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const cx = -beam * 0.35 + c * cellW + 1;
        const cy = cargoTop + r * cellH + 1;
        ctx.fillStyle = colors[(r * 3 + c) % colors.length];
        ctx.fillRect(cx, cy, cellW - 2, cellH - 2);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.2)';
        ctx.fillRect(cx, cy, cellW - 2, (cellH - 2) * 0.3);
      }
    }
  }

  // 6. Stern White Accommodation Superstructure & Bridge Wings
  const bridgeY = halfL * 0.54;
  const bridgeH = length * 0.16;
  const bridgeW = beam * 0.78;

  // Drop shadow behind bridge
  ctx.fillStyle = 'rgba(2, 6, 23, 0.5)';
  ctx.fillRect(-bridgeW * 0.5 + 2, bridgeY + 3, bridgeW, bridgeH);

  // Bridge wings (extending across full beam)
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(-halfB * 0.96, bridgeY + bridgeH * 0.14, beam * 0.96, bridgeH * 0.28);

  // Main white deckhouse tiers
  const supGrad = ctx.createLinearGradient(-bridgeW * 0.5, bridgeY, bridgeW * 0.5, bridgeY + bridgeH);
  supGrad.addColorStop(0, '#ffffff');
  supGrad.addColorStop(0.55, '#e2e8f0');
  supGrad.addColorStop(1, '#94a3b8');
  ctx.fillStyle = supGrad;
  ctx.fillRect(-bridgeW * 0.5, bridgeY, bridgeW, bridgeH);
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.35)';
  ctx.lineWidth = 0.9;
  ctx.strokeRect(-bridgeW * 0.5, bridgeY, bridgeW, bridgeH);

  // Dark glazed bridge window strip
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(-bridgeW * 0.42, bridgeY + 2, bridgeW * 0.84, Math.max(2.6, bridgeH * 0.2));
  ctx.fillStyle = 'rgba(56, 189, 248, 0.55)';
  ctx.fillRect(-bridgeW * 0.38, bridgeY + 2.5, bridgeW * 0.76, Math.max(1.2, bridgeH * 0.08));

  // Signature HD Funnel (exhaust casing) behind bridge
  const funnelW = beam * 0.24;
  const funnelH = length * 0.08;
  const funnelY = bridgeY + bridgeH * 0.55;
  ctx.fillStyle = '#065f46';
  ctx.fillRect(-funnelW * 0.5, funnelY, funnelW, funnelH);
  ctx.fillStyle = '#10b981';
  ctx.fillRect(-funnelW * 0.5, funnelY + funnelH * 0.25, funnelW, funnelH * 0.35);
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(-funnelW * 0.34, funnelY + funnelH * 0.65, funnelW * 0.68, funnelH * 0.25);

  // Twin orange lifeboats on port & starboard bridge flanks
  ctx.fillStyle = '#f97316';
  ctx.fillRect(-halfB * 0.86, bridgeY + bridgeH * 0.48, beam * 0.1, length * 0.065);
  ctx.fillRect(halfB * 0.76, bridgeY + bridgeH * 0.48, beam * 0.1, length * 0.065);

  // Navigation lights (Port Red / Starboard Emerald / Masthead White)
  ctx.fillStyle = '#ef4444';
  ctx.beginPath();
  ctx.arc(-halfB * 0.95, bridgeY + bridgeH * 0.26, 2.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#10b981';
  ctx.beginPath();
  ctx.arc(halfB * 0.95, bridgeY + bridgeH * 0.26, 2.2, 0, Math.PI * 2);
  ctx.fill();

  // Optional eco-shield / active radar aura
  if (shieldGlow) {
    ctx.strokeStyle = 'rgba(52, 211, 153, 0.85)';
    ctx.lineWidth = 2.5;
    traceHull(1.14);
    ctx.stroke();
  }

  ctx.restore();
}

/** Realistic Harbour Azimuth Tugboat (top-down, facing -Y) */
export function drawDetailedTugboat(
  ctx: CanvasRenderingContext2D,
  opts: {
    length: number;
    beam: number;
    accentColor?: string;
    thrust?: number;
    time?: number;
  }
): void {
  const { length, beam, accentColor = '#f59e0b', thrust = 0.4, time = 0 } = opts;
  const halfL = length * 0.5;
  const halfB = beam * 0.5;

  ctx.save();

  // Azimuth thruster foam wash
  if (thrust > 0.05) {
    const washL = length * (0.45 + thrust * 0.85);
    const pulse = 0.85 + 0.15 * Math.sin(time * 18);
    const wGrad = ctx.createLinearGradient(0, halfL * 0.7, 0, halfL + washL);
    wGrad.addColorStop(0, `rgba(224, 242, 254, ${(0.55 * thrust * pulse).toFixed(2)})`);
    wGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = wGrad;
    ctx.beginPath();
    ctx.moveTo(-halfB * 0.55, halfL * 0.85);
    ctx.lineTo(halfB * 0.55, halfL * 0.85);
    ctx.lineTo(halfB * 1.15, halfL + washL);
    ctx.lineTo(-halfB * 1.15, halfL + washL);
    ctx.closePath();
    ctx.fill();
  }

  // Drop shadow
  ctx.fillStyle = 'rgba(2, 6, 23, 0.48)';
  ctx.beginPath();
  ctx.roundRect(-halfB + 2, -halfL + 3, beam, length, [halfB, halfB, halfB * 0.45, halfB * 0.45]);
  ctx.fill();

  // Heavy black rubber bow push-fender & perimeter rubbing strake
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.roundRect(-halfB * 1.08, -halfL * 1.06, beam * 1.08, length * 1.08, [halfB, halfB, halfB * 0.45, halfB * 0.45]);
  ctx.fill();

  // Painted tug hull
  const hullGrad = ctx.createLinearGradient(-halfB, 0, halfB, 0);
  hullGrad.addColorStop(0, '#991b1b');
  hullGrad.addColorStop(0.5, accentColor);
  hullGrad.addColorStop(1, '#78350f');
  ctx.fillStyle = hullGrad;
  ctx.beginPath();
  ctx.roundRect(-halfB * 0.9, -halfL * 0.88, beam * 0.9, length * 0.88, [halfB * 0.85, halfB * 0.85, halfB * 0.3, halfB * 0.3]);
  ctx.fill();

  // Non-slip dark green work deck
  ctx.fillStyle = '#14532d';
  ctx.beginPath();
  ctx.roundRect(-halfB * 0.72, -halfL * 0.68, beam * 0.72, length * 0.72, [halfB * 0.6, halfB * 0.6, 4, 4]);
  ctx.fill();

  // White wheelhouse cabin
  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.roundRect(-halfB * 0.48, -halfL * 0.42, beam * 0.48, length * 0.44, 4);
  ctx.fill();

  // Wrap-around dark wheelhouse windows
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(-halfB * 0.4, -halfL * 0.36, beam * 0.4, length * 0.14);

  // Twin exhaust stacks & aft towing winch
  ctx.fillStyle = '#334155';
  ctx.beginPath();
  ctx.arc(-halfB * 0.28, halfL * 0.15, Math.max(2, beam * 0.09), 0, Math.PI * 2);
  ctx.arc(halfB * 0.28, halfL * 0.15, Math.max(2, beam * 0.09), 0, Math.PI * 2);
  ctx.fill();

  // Spinning radar bar on roof
  ctx.save();
  ctx.translate(0, -halfL * 0.16);
  ctx.rotate(time * 4.5);
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(-beam * 0.18, 0);
  ctx.lineTo(beam * 0.18, 0);
  ctx.stroke();
  ctx.restore();

  ctx.restore();
}

/** 3D Beveled Riveted Shipbuilding Hull Block */
export function drawDetailedHullBlock(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  opts: {
    baseColor: string;
    darkColor: string;
    highlightColor?: string;
    accentColor?: string;
    label?: string;
    showPadeyes?: boolean;
    perfectGlow?: number;
  }
): void {
  const {
    baseColor,
    darkColor,
    highlightColor = 'rgba(255,255,255,0.28)',
    accentColor = '#f59e0b',
    label,
    showPadeyes = true,
    perfectGlow = 0,
  } = opts;

  ctx.save();

  // Drop shadow
  ctx.fillStyle = 'rgba(2, 6, 23, 0.45)';
  ctx.fillRect(x + 3, y + 4, w, h);

  // Main beveled metallic gradient
  const grad = ctx.createLinearGradient(x, y, x, y + h);
  grad.addColorStop(0, baseColor);
  grad.addColorStop(0.55, baseColor);
  grad.addColorStop(1, darkColor);
  ctx.fillStyle = grad;
  ctx.fillRect(x, y, w, h);

  // Brushed steel pattern overlay
  const steel = getSteelPattern(ctx, 'mid');
  if (steel) {
    ctx.save();
    ctx.globalAlpha = 0.24;
    ctx.fillStyle = steel;
    ctx.fillRect(x, y, w, h);
    ctx.restore();
  }

  // Structural recessed bulkhead panel ribs
  const ribCount = Math.max(2, Math.floor(w / 46));
  const ribW = (w - 14) / ribCount;
  for (let i = 0; i < ribCount; i++) {
    const rx = x + 7 + i * ribW;
    const ry = y + 5;
    const rw = ribW - 5;
    const rh = h - 10;
    if (rw > 8 && rh > 6) {
      ctx.fillStyle = 'rgba(2, 6, 23, 0.22)';
      ctx.fillRect(rx, ry, rw, rh);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
      ctx.lineWidth = 0.8;
      ctx.strokeRect(rx + 0.5, ry + 0.5, rw - 1, rh - 1);
    }
  }

  // Industrial safety accent band along lower flange
  ctx.fillStyle = accentColor;
  ctx.globalAlpha = 0.82;
  ctx.fillRect(x + 2, y + h - 5, w - 4, 3);
  ctx.globalAlpha = 1;

  // Top specular bevel & bottom weld shadow
  ctx.fillStyle = highlightColor;
  ctx.fillRect(x, y, w, 2.5);
  ctx.fillStyle = 'rgba(2, 6, 23, 0.48)';
  ctx.fillRect(x, y + h - 2, w, 2);

  // Crisp steel outline
  ctx.strokeStyle = 'rgba(226, 232, 240, 0.34)';
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);

  // Corner weld rivets
  const rivets = [
    [x + 5, y + 5],
    [x + w - 5, y + 5],
    [x + 5, y + h - 7],
    [x + w - 5, y + h - 7],
  ];
  for (const [rx, ry] of rivets) {
    ctx.fillStyle = 'rgba(15, 23, 42, 0.7)';
    ctx.beginPath();
    ctx.arc(rx, ry, 1.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(241, 245, 249, 0.5)';
    ctx.beginPath();
    ctx.arc(rx - 0.5, ry - 0.5, 0.8, 0, Math.PI * 2);
    ctx.fill();
  }

  // Top lifting padeyes (lugs) for crane rigging
  if (showPadeyes && w > 48) {
    const lugOffsets = [x + w * 0.22, x + w * 0.78];
    for (const lx of lugOffsets) {
      ctx.fillStyle = '#475569';
      ctx.beginPath();
      ctx.arc(lx, y, 4.5, Math.PI, 0);
      ctx.fill();
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(lx, y - 1, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Stenciled shipyard block ID badge
  if (label && w > 64 && h >= 22) {
    ctx.fillStyle = 'rgba(15, 23, 42, 0.62)';
    const badgeW = Math.min(w - 20, Math.max(46, label.length * 7.2 + 12));
    ctx.fillRect(x + (w - badgeW) * 0.5, y + (h - 14) * 0.5 - 1, badgeW, 13);
    ctx.fillStyle = 'rgba(248, 250, 252, 0.92)';
    ctx.font = '700 9px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x + w * 0.5, y + h * 0.5 - 0.5);
  }

  // Molten golden weld-flash aura on perfect placement
  if (perfectGlow > 0.01) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = `rgba(253, 224, 71, ${(perfectGlow * 0.9).toFixed(2)})`;
    ctx.lineWidth = 3;
    ctx.strokeRect(x - 1, y - 1, w + 2, h + 2);
    ctx.restore();
  }

  ctx.restore();
}

/** Machined 3D Hexagonal High-Tensile Marine Bolt */
export function drawHexBolt3D(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  angle: number,
  opts: {
    state: 'idle' | 'active' | 'done' | 'over';
    progress?: number;
    label?: string;
  }
): void {
  const { state, progress = 0, label } = opts;
  ctx.save();
  ctx.translate(x, y);

  // Recessed machined washer flange & cast shadow
  ctx.fillStyle = 'rgba(2, 6, 23, 0.62)';
  ctx.beginPath();
  ctx.arc(2.5, 3.5, radius * 1.24, 0, Math.PI * 2);
  ctx.fill();

  const washerGrad = ctx.createLinearGradient(-radius * 1.2, -radius * 1.2, radius * 1.2, radius * 1.2);
  washerGrad.addColorStop(0, '#94a3b8');
  washerGrad.addColorStop(0.5, '#475569');
  washerGrad.addColorStop(1, '#1e293b');
  ctx.fillStyle = washerGrad;
  ctx.beginPath();
  ctx.arc(0, 0, radius * 1.22, 0, Math.PI * 2);
  ctx.fill();

  // Status halo ring around washer
  if (state === 'active') {
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.9)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, radius * 1.36, 0, Math.PI * 2);
    ctx.stroke();
  } else if (state === 'done') {
    ctx.strokeStyle = 'rgba(16, 185, 129, 0.85)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(0, 0, radius * 1.34, 0, Math.PI * 2);
    ctx.stroke();
  } else if (state === 'over') {
    ctx.strokeStyle = 'rgba(239, 68, 68, 0.9)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, radius * 1.34, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Rotated hexagonal nut body
  ctx.save();
  ctx.rotate(angle);
  const hexPath = (r: number) => {
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 3) * i - Math.PI / 6;
      const hx = Math.cos(a) * r;
      const hy = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(hx, hy);
      else ctx.lineTo(hx, hy);
    }
    ctx.closePath();
  };

  const nutGrad = ctx.createLinearGradient(-radius, -radius, radius, radius);
  if (state === 'done') {
    nutGrad.addColorStop(0, '#a7f3d0');
    nutGrad.addColorStop(0.45, '#10b981');
    nutGrad.addColorStop(1, '#064e3b');
  } else if (state === 'over') {
    nutGrad.addColorStop(0, '#fca5a5');
    nutGrad.addColorStop(0.45, '#dc2626');
    nutGrad.addColorStop(1, '#7f1d1d');
  } else if (state === 'active') {
    nutGrad.addColorStop(0, '#f8fafc');
    nutGrad.addColorStop(0.45, '#38bdf8');
    nutGrad.addColorStop(1, '#1e3a8a');
  } else {
    nutGrad.addColorStop(0, '#e2e8f0');
    nutGrad.addColorStop(0.48, '#64748b');
    nutGrad.addColorStop(1, '#1e293b');
  }
  hexPath(radius);
  ctx.fillStyle = nutGrad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.42)';
  ctx.lineWidth = 1.1;
  ctx.stroke();

  // Machined chamfer ring on top face
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.72, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.35)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Threaded stud center core
  const coreGrad = ctx.createRadialGradient(-radius * 0.15, -radius * 0.15, 1, 0, 0, radius * 0.46);
  coreGrad.addColorStop(0, '#94a3b8');
  coreGrad.addColorStop(0.6, '#334155');
  coreGrad.addColorStop(1, '#0f172a');
  ctx.fillStyle = coreGrad;
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.44, 0, Math.PI * 2);
  ctx.fill();

  // Yellow QA torque witness mark stripe
  if (state === 'done' || progress > 0.25) {
    ctx.strokeStyle = state === 'over' ? '#fef08a' : '#facc15';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, -radius * 0.45);
    ctx.lineTo(0, -radius * 1.18);
    ctx.stroke();
  }
  ctx.restore();

  // Optional sequence number
  if (label) {
    ctx.fillStyle = '#f8fafc';
    ctx.font = `800 ${Math.max(9, Math.round(radius * 0.56))}px ui-sans-serif, system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 0, 0.5);
  }

  ctx.restore();
}

/** Subtle cinematic vignette & optional volumetric dockyard floodlights */
export function drawAtmosphericOverlay(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  opts: {
    vignette?: number;
    warmTopGlow?: number;
  } = {}
): void {
  const { vignette = 0.28, warmTopGlow = 0 } = opts;

  ctx.save();
  if (warmTopGlow > 0) {
    const glow = ctx.createRadialGradient(w * 0.5, 0, 10, w * 0.5, 0, Math.max(w, h) * 0.65);
    glow.addColorStop(0, `rgba(186, 230, 253, ${warmTopGlow.toFixed(3)})`);
    glow.addColorStop(1, 'rgba(186, 230, 253, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);
  }

  if (vignette > 0) {
    const vig = ctx.createRadialGradient(
      w * 0.5,
      h * 0.5,
      Math.min(w, h) * 0.34,
      w * 0.5,
      h * 0.5,
      Math.max(w, h) * 0.78
    );
    vig.addColorStop(0, 'rgba(2, 6, 23, 0)');
    vig.addColorStop(1, `rgba(2, 6, 23, ${vignette.toFixed(3)})`);
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, w, h);
  }
  ctx.restore();
}
