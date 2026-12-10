// Shared high-performance 2D Canvas FX & rendering helpers for HD Shipyard Arcade
// Keeps visual juice (popups, shockwaves, sparks, screen shake) inside the 60fps Canvas loop
// with zero React re-render overhead.

import { getGameCanvasFont } from "./gameFonts";

export interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  subtext?: string;
  color: string;
  life: number;
  maxLife: number;
  scale: number;
}

export interface ShockwaveRing {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  color: string;
  lineWidth: number;
  life: number;
  maxLife: number;
}

export interface SparkParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
  gravity: number;
  drag: number;
}

export class CanvasFXManager {
  public popups: FloatingText[] = [];
  public rings: ShockwaveRing[] = [];
  public sparks: SparkParticle[] = [];
  public shakeTime = 0;
  public shakeIntensity = 0;
  public hitStopTimer = 0;
  public flashAlpha = 0;
  public flashColor = "#ffffff";

  public reset() {
    this.popups.length = 0;
    this.rings.length = 0;
    this.sparks.length = 0;
    this.shakeTime = 0;
    this.shakeIntensity = 0;
    this.hitStopTimer = 0;
    this.flashAlpha = 0;
  }

  public triggerShake(intensity: number, duration = 0.22) {
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
    this.shakeTime = Math.max(this.shakeTime, duration);
  }

  public triggerFlash(color: string, alpha = 0.28) {
    this.flashColor = color;
    this.flashAlpha = Math.max(this.flashAlpha, alpha);
  }

  public triggerHitStop(duration = 0.045) {
    this.hitStopTimer = Math.max(this.hitStopTimer, duration);
  }

  public addPopup(
    x: number,
    y: number,
    text: string,
    color = "#fbbf24",
    options?: { subtext?: string; scale?: number; duration?: number; vy?: number }
  ) {
    if (this.popups.length > 24) this.popups.shift();
    const dur = options?.duration ?? 0.95;
    this.popups.push({
      x,
      y,
      vy: options?.vy ?? -58,
      text,
      subtext: options?.subtext,
      color,
      life: dur,
      maxLife: dur,
      scale: options?.scale ?? 1,
    });
  }

  public addRing(
    x: number,
    y: number,
    maxRadius: number,
    color: string,
    options?: { startRadius?: number; lineWidth?: number; duration?: number }
  ) {
    if (this.rings.length > 20) this.rings.shift();
    const dur = options?.duration ?? 0.42;
    this.rings.push({
      x,
      y,
      radius: options?.startRadius ?? 8,
      maxRadius,
      color,
      lineWidth: options?.lineWidth ?? 3,
      life: dur,
      maxLife: dur,
    });
  }

  public burstSparks(
    x: number,
    y: number,
    count: number,
    colors: string[],
    options?: {
      speedMin?: number;
      speedMax?: number;
      sizeMin?: number;
      sizeMax?: number;
      gravity?: number;
      drag?: number;
      lifeMin?: number;
      lifeMax?: number;
      angleMin?: number;
      angleMax?: number;
    }
  ) {
    const cap = 180;
    const speedMin = options?.speedMin ?? 60;
    const speedMax = options?.speedMax ?? 220;
    const sizeMin = options?.sizeMin ?? 1.8;
    const sizeMax = options?.sizeMax ?? 4.2;
    const gravity = options?.gravity ?? 260;
    const drag = options?.drag ?? 0.95;
    const lifeMin = options?.lifeMin ?? 0.35;
    const lifeMax = options?.lifeMax ?? 0.75;
    const angleMin = options?.angleMin ?? 0;
    const angleMax = options?.angleMax ?? Math.PI * 2;

    for (let i = 0; i < count; i++) {
      if (this.sparks.length >= cap) this.sparks.shift();
      const angle = angleMin + Math.random() * (angleMax - angleMin);
      const speed = speedMin + Math.random() * (speedMax - speedMin);
      const life = lifeMin + Math.random() * (lifeMax - lifeMin);
      this.sparks.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: sizeMin + Math.random() * (sizeMax - sizeMin),
        color: colors[i % colors.length],
        life,
        maxLife: life,
        gravity,
        drag,
      });
    }
  }

  /**
   * Advances FX timers. Returns effective gameplay dt (0 during hit-stop).
   */
  public step(rawDt: number): number {
    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - rawDt);
      if (this.shakeTime === 0) this.shakeIntensity = 0;
    }

    if (this.flashAlpha > 0) {
      this.flashAlpha = Math.max(0, this.flashAlpha - rawDt * 1.9);
    }

    for (let i = this.popups.length - 1; i >= 0; i--) {
      const p = this.popups[i];
      p.life -= rawDt;
      p.y += p.vy * rawDt;
      p.vy *= Math.pow(0.25, rawDt);
      if (p.life <= 0) this.popups.splice(i, 1);
    }

    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.life -= rawDt;
      const t = 1 - Math.max(0, r.life / r.maxLife);
      const eased = 1 - Math.pow(1 - t, 3);
      r.radius = r.maxRadius * eased;
      if (r.life <= 0) this.rings.splice(i, 1);
    }

    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const sp = this.sparks[i];
      sp.life -= rawDt;
      sp.vx *= Math.pow(sp.drag, rawDt * 60);
      sp.vy = sp.vy * Math.pow(sp.drag, rawDt * 60) + sp.gravity * rawDt;
      sp.x += sp.vx * rawDt;
      sp.y += sp.vy * rawDt;
      if (sp.life <= 0) this.sparks.splice(i, 1);
    }

    if (this.hitStopTimer > 0) {
      this.hitStopTimer = Math.max(0, this.hitStopTimer - rawDt);
      return 0;
    }
    return rawDt;
  }

  public getShakeOffset(): { x: number; y: number } {
    if (this.shakeTime <= 0 || this.shakeIntensity <= 0) return { x: 0, y: 0 };
    const mag = this.shakeIntensity * Math.min(1, this.shakeTime * 6);
    return {
      x: (Math.random() - 0.5) * 2 * mag,
      y: (Math.random() - 0.5) * 2 * mag,
    };
  }

  public renderWorldFX(ctx: CanvasRenderingContext2D) {
    // Shockwaves with subtle glow
    for (const r of this.rings) {
      const alpha = Math.max(0, r.life / r.maxLife);
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = alpha * 0.85;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = Math.max(1.2, r.lineWidth * alpha);
      ctx.beginPath();
      ctx.arc(r.x, r.y, Math.max(1, r.radius), 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = alpha * 0.35;
      ctx.lineWidth = Math.max(2.5, r.lineWidth * alpha * 2.4);
      ctx.stroke();
      ctx.restore();
    }

    // Glowing sparks with additive motion streak & incandescent core
    if (this.sparks.length > 0) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.lineCap = "round";
      for (const sp of this.sparks) {
        const alpha = Math.max(0, sp.life / sp.maxLife);
        const tailX = sp.x - sp.vx * 0.032;
        const tailY = sp.y - sp.vy * 0.032;

        // Outer colored bloom trail
        ctx.globalAlpha = alpha * 0.45;
        ctx.strokeStyle = sp.color;
        ctx.lineWidth = sp.size * 2.1;
        ctx.beginPath();
        ctx.moveTo(sp.x, sp.y);
        ctx.lineTo(tailX, tailY);
        ctx.stroke();

        // Crisp bright spark core
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = Math.max(1, sp.size * 0.72);
        ctx.beginPath();
        ctx.moveTo(sp.x, sp.y);
        ctx.lineTo(sp.x - sp.vx * 0.015, sp.y - sp.vy * 0.015);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  public renderScreenFX(ctx: CanvasRenderingContext2D, w: number, h: number) {
    // Screen impact flash
    if (this.flashAlpha > 0.005) {
      ctx.save();
      ctx.globalAlpha = this.flashAlpha;
      ctx.fillStyle = this.flashColor;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }

    // Floating score / combo popups
    for (const p of this.popups) {
      const progress = 1 - p.life / p.maxLife;
      const alpha = progress < 0.7 ? 1 : Math.max(0, (1 - progress) / 0.3);
      const popScale = progress < 0.14 ? 0.75 + (progress / 0.14) * 0.35 : 1.05 - progress * 0.1;

      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.scale(p.scale * popScale, p.scale * popScale);
      ctx.globalAlpha = alpha;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";

      ctx.font = getGameCanvasFont(15, "black");
      ctx.lineWidth = 4;
      ctx.strokeStyle = "rgba(2, 6, 23, 0.85)";
      ctx.strokeText(p.text, 0, 0);
      ctx.fillStyle = p.color;
      ctx.fillText(p.text, 0, 0);

      if (p.subtext) {
        ctx.font = getGameCanvasFont(10, "bold");
        ctx.lineWidth = 3;
        ctx.strokeText(p.subtext, 0, 17);
        ctx.fillStyle = "#e2e8f0";
        ctx.fillText(p.subtext, 0, 17);
      }

      ctx.restore();
    }
  }
}

/**
 * Configures a canvas for crisp HiDPI rendering while returning logical CSS dimensions.
 */
export function setupHiDPICanvas(
  canvas: HTMLCanvasElement,
  width: number,
  height: number,
  maxDpr = 2
): { w: number; h: number; dpr: number } {
  const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
  const w = Math.max(300, Math.floor(width));
  const h = Math.max(240, Math.floor(height));
  const targetW = Math.floor(w * dpr);
  const targetH = Math.floor(h * dpr);

  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;
  return { w, h, dpr };
}
