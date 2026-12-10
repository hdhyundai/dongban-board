import React, { useState, useEffect, useRef, useCallback } from "react";
import { GameIntroBackdrop, GameIntroBanner } from "./GameIntroVisuals";
import { Play, RotateCcw, Volume2, VolumeX, Cog, Zap, Award, Flame } from "lucide-react";
import confetti from "canvas-confetti";
import { gameAudio } from "../../lib/gameSounds";
import { getGameCanvasFont } from "../../lib/gameFonts";
import { CanvasFXManager, setupHiDPICanvas } from "../../lib/gameEffects";
import { drawAtmosphericOverlay, drawOceanSurface } from "../../lib/gameGraphics";

interface PropellerTuneGameProps {
  onFinish: (score: number) => void;
}

interface PulseWave {
  radius: number;
  maxRadius: number;
  speed: number;
  hit: boolean;
  isGolden: boolean;
}

interface CavitationBubble {
  angle: number;
  r: number;
  life: number;
  maxLife: number;
  size: number;
}

export default function PropellerTuneGame({ onFinish }: PropellerTuneGameProps) {
  const [gameState, setGameState] = useState<"READY" | "PLAYING" | "GAMEOVER">("READY");
  const [endReason, setEndReason] = useState<"VICTORY" | "TIMEOUT">("VICTORY");
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [maxCombo, setMaxCombo] = useState(0);
  const [torqueProgress, setTorqueProgress] = useState(0); // 0 to 100%
  const [rpm, setRpm] = useState(15);
  const [overdrive, setOverdrive] = useState(false);
  const [timeLeft, setTimeLeft] = useState(38);
  const [isMuted, setIsMuted] = useState(gameAudio.getMuted());

  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fxRef = useRef<CanvasFXManager>(new CanvasFXManager());

  const stateRef = useRef({
    isPlaying: false,
    w: 720,
    h: 350,
    dpr: 1,
    targetRadius: 118,
    propellerAngle: 0,
    propellerSpeed: 0.7,
    pulses: [] as PulseWave[],
    bubbles: [] as CavitationBubble[],
    nextPulseTime: 0,
    score: 0,
    combo: 0,
    maxCombo: 0,
    torque: 0,
    timeLeft: 38,
    perfectHits: 0,
    waveJitter: 0.4,
    ringPulse: 0,
  });

  const finishGame = useCallback(
    (reason: "VICTORY" | "TIMEOUT") => {
      const st = stateRef.current;
      if (!st.isPlaying) return;
      st.isPlaying = false;

      let finalScore = st.score;
      if (reason === "VICTORY") {
        const timeBonus = st.timeLeft * 120;
        finalScore = st.score + 2500 + timeBonus;
        st.score = finalScore;
        gameAudio.playVictory();
        gameAudio.playShipHorn();
        confetti({ particleCount: 80, spread: 72, origin: { y: 0.6 } });
      } else {
        gameAudio.playDrop();
      }

      setScore(finalScore);
      setMaxCombo(st.maxCombo);
      setTorqueProgress(Math.round(st.torque));
      setEndReason(reason);
      setGameState("GAMEOVER");
      onFinish(finalScore);
    },
    [onFinish]
  );

  const toggleSound = () => {
    const muted = gameAudio.toggleMute();
    setIsMuted(muted);
  };

  const startGame = () => {
    gameAudio.playStart();
    gameAudio.playMetalClang(550);
    fxRef.current.reset();

    const st = stateRef.current;
    st.isPlaying = true;
    st.propellerAngle = 0;
    st.propellerSpeed = 1.25;
    st.pulses = [];
    st.bubbles = [];
    st.nextPulseTime = performance.now() + 550;
    st.score = 0;
    st.combo = 0;
    st.maxCombo = 0;
    st.torque = 0;
    st.timeLeft = 38;
    st.perfectHits = 0;
    st.waveJitter = 0.55;
    st.ringPulse = 0;

    setScore(0);
    setCombo(0);
    setMaxCombo(0);
    setTorqueProgress(0);
    setRpm(15);
    setOverdrive(false);
    setTimeLeft(38);
    setGameState("PLAYING");
  };

  // Countdown timer
  useEffect(() => {
    if (gameState !== "PLAYING") return;
    const interval = setInterval(() => {
      const st = stateRef.current;
      if (!st.isPlaying) return;
      st.timeLeft -= 1;
      setTimeLeft(st.timeLeft);
      if (st.timeLeft <= 0) {
        clearInterval(interval);
        finishGame("TIMEOUT");
      }
    }, 1000);
    return () => clearInterval(interval);
  }, [gameState, finishGame]);

  const handleTuneAction = useCallback(() => {
    const st = stateRef.current;
    const fx = fxRef.current;
    if (!st.isPlaying) return;

    const cx = st.w / 2;
    const cy = st.h / 2 - 12;
    const targetR = st.targetRadius;

    let closestIdx = -1;
    let minDiff = 9999;
    for (let i = 0; i < st.pulses.length; i++) {
      const p = st.pulses[i];
      if (p.hit) continue;
      const diff = Math.abs(p.radius - targetR);
      if (diff < minDiff) {
        minDiff = diff;
        closestIdx = i;
      }
    }

    if (closestIdx !== -1 && minDiff < 30) {
      const p = st.pulses[closestIdx];
      p.hit = true;

      const wasOverdrive = st.combo >= 5;
      let basePts = 0;
      let label = "";
      let sub = "";
      let color = "#38bdf8";
      let torqueGain = 5;

      if (minDiff < 9.5) {
        basePts = 380;
        label = p.isGolden ? "★ GOLDEN PERFECT!" : "PERFECT 0.01mm";
        color = "#facc15";
        torqueGain = p.isGolden ? 12 : 8.5;
        st.combo += 1;
        st.perfectHits += 1;
        st.waveJitter = Math.max(0.04, st.waveJitter - 0.12);
        fx.triggerHitStop(0.032);
        fx.triggerShake(4.5, 0.14);
        gameAudio.playMetalClang(720 + Math.min(st.combo * 45, 620));
      } else if (minDiff < 19) {
        basePts = 220;
        label = p.isGolden ? "★ GOLDEN GREAT" : "EXCELLENT 0.03mm";
        color = "#34d399";
        torqueGain = p.isGolden ? 9 : 6;
        st.combo += 1;
        st.waveJitter = Math.max(0.08, st.waveJitter - 0.06);
        gameAudio.playMetalClang(600);
      } else {
        basePts = 110;
        label = "GOOD 0.08mm";
        color = "#60a5fa";
        torqueGain = 4;
        st.combo = 1;
        gameAudio.playMetalClang(500);
      }

      st.maxCombo = Math.max(st.maxCombo, st.combo);
      const isNowOverdrive = st.combo >= 5;
      if (!wasOverdrive && isNowOverdrive) {
        gameAudio.playFever();
        fx.triggerFlash("#facc15", 0.22);
      }

      const goldMult = p.isGolden ? 2 : 1;
      const comboMult = Math.min(4, Math.floor(st.combo / 4) + 1);
      const overdriveMult = isNowOverdrive ? 2 : 1;
      const earned = basePts * goldMult * comboMult * overdriveMult;

      st.score += earned;
      st.torque = Math.min(100, st.torque + torqueGain);
      st.propellerSpeed = 1.25 + (st.torque / 100) * 5.2;
      st.ringPulse = 1;

      sub = `+${earned.toLocaleString()}점${isNowOverdrive ? " · OVERDRIVE x2" : ""}`;

      // Ring burst & directional radial sparks around the alignment sensor ring
      fx.addRing(cx, cy, targetR + 44, color, { startRadius: targetR - 4, lineWidth: 4, duration: 0.42 });
      const sparkCount = minDiff < 9.5 ? 28 : 16;
      for (let k = 0; k < sparkCount; k++) {
        const ang = (k / sparkCount) * Math.PI * 2 + Math.random() * 0.2;
        const sx = cx + Math.cos(ang) * targetR;
        const sy = cy + Math.sin(ang) * targetR;
        fx.burstSparks(
          sx,
          sy,
          1,
          p.isGolden || minDiff < 9.5 ? ["#fde047", "#f59e0b", "#ffffff"] : [color, "#e0f2fe"],
          {
            speedMin: 70,
            speedMax: 180,
            gravity: 30,
            angleMin: ang - 0.35,
            angleMax: ang + 0.35,
            lifeMin: 0.28,
            lifeMax: 0.55,
          }
        );
      }
      fx.addPopup(cx, cy - targetR * 0.55, label, color, {
        subtext: sub,
        scale: minDiff < 9.5 ? 1.18 : 1.0,
      });

      setScore(st.score);
      setCombo(st.combo);
      setMaxCombo(st.maxCombo);
      setOverdrive(isNowOverdrive);
      setTorqueProgress(Math.round(st.torque));
      setRpm(Math.round(15 + (st.torque / 100) * 75));

      if (st.torque >= 100) {
        finishGame("VICTORY");
      }
    } else {
      st.combo = 0;
      st.waveJitter = Math.min(0.8, st.waveJitter + 0.2);
      setCombo(0);
      setOverdrive(false);
      fx.triggerShake(5, 0.16);
      fx.addPopup(cx, cy - targetR * 0.5, "MISS (공차 초과)", "#f87171", { scale: 1.0 });
      gameAudio.playError();
    }
  }, [finishGame]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.code === "Space" || e.code === "Enter") {
        if (!stateRef.current.isPlaying) return;
        e.preventDefault();
        handleTuneAction();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [handleTuneAction]);

  // Persistent Canvas Render Loop + ResizeObserver
  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const syncSize = () => {
      const rect = wrap.getBoundingClientRect();
      if (rect.width < 60 || rect.height < 60) return;
      const { w, h, dpr } = setupHiDPICanvas(canvas, rect.width, rect.height, 2);
      stateRef.current.w = w;
      stateRef.current.h = h;
      stateRef.current.dpr = dpr;
      stateRef.current.targetRadius = Math.max(76, Math.min(126, Math.min(w, h) * 0.34));
    };

    syncSize();
    const ro = new ResizeObserver(syncSize);
    ro.observe(wrap);

    let animId = 0;
    let lastTime = performance.now();

    const loop = (now: number) => {
      const rawDt = Math.min((now - lastTime) / 1000, 0.06);
      lastTime = now;
      const fx = fxRef.current;
      const dt = fx.step(rawDt);
      const st = stateRef.current;
      const { w, h, dpr, targetRadius } = st;
      const cx = w / 2;
      const cy = h / 2 - 12;

      // Always rotate propeller (slow idle in READY/GAMEOVER, fast when PLAYING)
      const activeSpeed = st.isPlaying ? st.propellerSpeed : 0.45;
      st.propellerAngle += activeSpeed * rawDt;
      st.ringPulse = Math.max(0, st.ringPulse - rawDt * 3.5);

      if (st.isPlaying && dt > 0) {
        // Spawn cavitation bubbles off blade tips at higher RPM
        if (st.torque > 20 && Math.random() < (st.torque / 100) * 0.65) {
          const bladeIdx = Math.floor(Math.random() * 5);
          const tipAngle = st.propellerAngle + (bladeIdx * Math.PI * 2) / 5 - Math.PI / 2;
          st.bubbles.push({
            angle: tipAngle,
            r: targetRadius * 0.72 + (Math.random() - 0.5) * 8,
            life: 0.45,
            maxLife: 0.45,
            size: 1.5 + Math.random() * 2.5,
          });
        }

        // Spawn rhythmic acoustic pulses
        if (now >= st.nextPulseTime && st.torque < 100) {
          const isGolden = Math.random() < 0.22;
          st.pulses.push({
            radius: 18,
            maxRadius: targetRadius + 62,
            speed: (isGolden ? 124 : 104) + (st.torque / 100) * 46,
            hit: false,
            isGolden,
          });
          const interval = Math.max(540, 1080 - (st.torque / 100) * 390);
          st.nextPulseTime = now + interval;
        }

        // Update pulses
        for (let i = st.pulses.length - 1; i >= 0; i--) {
          const p = st.pulses[i];
          p.radius += p.speed * dt;
          if (p.radius > p.maxRadius) {
            if (!p.hit) {
              st.combo = 0;
              st.torque = Math.max(0, st.torque - 3.5);
              st.waveJitter = Math.min(0.8, st.waveJitter + 0.14);
              setCombo(0);
              setOverdrive(false);
              setTorqueProgress(Math.round(st.torque));
              fx.addPopup(cx, cy - targetRadius * 0.45, "MISSED WAVE", "#f87171", { scale: 0.88 });
            }
            st.pulses.splice(i, 1);
          }
        }
      }

      // Update cavitation bubbles
      for (let i = st.bubbles.length - 1; i >= 0; i--) {
        const b = st.bubbles[i];
        b.life -= rawDt;
        b.r += rawDt * 24;
        b.angle -= rawDt * 0.4;
        if (b.life <= 0) st.bubbles.splice(i, 1);
      }

      // ================== DRAW ==================
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const shake = fx.getShakeOffset();
      ctx.translate(shake.x, shake.y);

      // 1. Underwater Stern-Tube Caustic Sea Backdrop with Volumetric Light Shafts
      drawOceanSurface(ctx, w, h, now * 0.001, {
        style: "underwater",
        waveAmp: 0.55,
      });
      // Stern-frame steel bossing vignette ring
      const sternShade = ctx.createRadialGradient(cx, cy, targetRadius * 0.45, cx, cy, Math.max(w, h) * 0.68);
      sternShade.addColorStop(0, st.combo >= 5 ? "rgba(250, 204, 21, 0.14)" : "rgba(56, 189, 248, 0.08)");
      sternShade.addColorStop(0.65, "rgba(4, 12, 24, 0.42)");
      sternShade.addColorStop(1, "rgba(2, 6, 23, 0.86)");
      ctx.fillStyle = sternShade;
      ctx.fillRect(-10, -10, w + 20, h + 20);

      // Overdrive golden radial glow
      if (st.combo >= 5 && st.isPlaying) {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        const odGrad = ctx.createRadialGradient(cx, cy, 20, cx, cy, targetRadius * 1.5);
        odGrad.addColorStop(0, "rgba(250, 204, 21, 0.22)");
        odGrad.addColorStop(0.6, "rgba(245, 158, 11, 0.08)");
        odGrad.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = odGrad;
        ctx.fillRect(0, 0, w, h);
        ctx.restore();
      }

      ctx.save();
      ctx.translate(cx, cy);

      // 2. Vernier Calibration Ticks & Concentric Rings
      const outerTickR = targetRadius + 24;
      for (let deg = 0; deg < 360; deg += 10) {
        const rad = (deg * Math.PI) / 180;
        const major = deg % 30 === 0;
        ctx.strokeStyle = major ? "rgba(148, 163, 184, 0.3)" : "rgba(148, 163, 184, 0.12)";
        ctx.lineWidth = major ? 1.5 : 1;
        ctx.beginPath();
        ctx.moveTo(Math.cos(rad) * (outerTickR - (major ? 7 : 3)), Math.sin(rad) * (outerTickR - (major ? 7 : 3)));
        ctx.lineTo(Math.cos(rad) * outerTickR, Math.sin(rad) * outerTickR);
        ctx.stroke();
      }

      for (const mult of [0.45, 0.72, 1.25]) {
        ctx.strokeStyle = "rgba(148, 163, 184, 0.1)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(0, 0, targetRadius * mult, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Check if any unhit pulse is currently inside the Perfect tolerance window!
      const hasPerfectWindow = st.pulses.some(
        (p) => !p.hit && Math.abs(p.radius - targetRadius) < 10.5
      );

      // 3. Laser Alignment Target Ring
      const ringColor = hasPerfectWindow
        ? "#facc15"
        : st.combo >= 5
        ? "#fbbf24"
        : "#00e5ff";

      // Soft zone band (±10px tolerance)
      ctx.strokeStyle = hasPerfectWindow ? "rgba(250, 204, 21, 0.28)" : "rgba(0, 229, 255, 0.1)";
      ctx.lineWidth = 18;
      ctx.beginPath();
      ctx.arc(0, 0, targetRadius, 0, Math.PI * 2);
      ctx.stroke();

      // Main dashed target ring
      ctx.strokeStyle = ringColor;
      ctx.lineWidth = hasPerfectWindow ? 4 : 2.5 + st.ringPulse * 2;
      ctx.setLineDash(hasPerfectWindow ? [] : [10, 7]);
      ctx.beginPath();
      ctx.arc(0, 0, targetRadius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // 4 Laser Sensor Pods at 90 degrees with faint radial laser beams
      for (let a = 0; a < 4; a++) {
        const rad = (a * Math.PI) / 2;
        const sx = Math.cos(rad) * targetRadius;
        const sy = Math.sin(rad) * targetRadius;
        const ex = Math.cos(rad) * (targetRadius + 30);
        const ey = Math.sin(rad) * (targetRadius + 30);

        ctx.strokeStyle = hasPerfectWindow ? "rgba(250, 204, 21, 0.65)" : "rgba(56, 189, 248, 0.35)";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(ex, ey);
        ctx.lineTo(sx, sy);
        ctx.stroke();

        ctx.fillStyle = hasPerfectWindow ? "#fef08a" : "#facc15";
        ctx.beginPath();
        ctx.arc(sx, sy, hasPerfectWindow ? 5.5 : 4.2, 0, Math.PI * 2);
        ctx.fill();
      }

      // 4. Cavitation Bubble Trail
      for (const b of st.bubbles) {
        const alpha = (b.life / b.maxLife) * 0.55;
        ctx.fillStyle = `rgba(186, 230, 253, ${alpha})`;
        ctx.beginPath();
        ctx.arc(Math.cos(b.angle) * b.r, Math.sin(b.angle) * b.r, b.size, 0, Math.PI * 2);
        ctx.fill();
      }

      // 5. Expanding Additive Holographic Acoustic Pulse Waves
      for (const p of st.pulses) {
        if (p.hit) continue;
        const distToTarget = Math.abs(p.radius - targetRadius);
        const inSweetSpot = distToTarget < 11;
        const alpha = Math.max(0, 1 - Math.max(0, (p.radius - targetRadius) / 62));

        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = Math.min(1, alpha + 0.15);
        // Outer glow halo
        ctx.strokeStyle = inSweetSpot ? "rgba(254, 240, 138, 0.45)" : p.isGolden ? "rgba(245, 158, 11, 0.35)" : "rgba(56, 189, 248, 0.3)";
        ctx.lineWidth = inSweetSpot ? 10 : 7;
        ctx.beginPath();
        ctx.arc(0, 0, p.radius, 0, Math.PI * 2);
        ctx.stroke();

        // Crisp core wavefront
        ctx.strokeStyle = inSweetSpot ? "#fef08a" : p.isGolden ? "#fbbf24" : "#7dd3fc";
        ctx.lineWidth = inSweetSpot ? 3.8 : p.isGolden ? 3 : 2.2;
        ctx.beginPath();
        ctx.arc(0, 0, p.radius, 0, Math.PI * 2);
        ctx.stroke();

        if (p.isGolden) {
          ctx.strokeStyle = "rgba(254, 240, 138, 0.72)";
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(0, 0, Math.max(4, p.radius - 6), 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
      }

      // 6. Sculpted CNC-Machined 5-Blade Ni-Al-Bronze Marine Propeller
      const bladeLength = targetRadius * 0.75;
      ctx.save();
      ctx.rotate(st.propellerAngle);

      // Soft underwater drop shadow behind propeller
      ctx.save();
      ctx.translate(4, 6);
      ctx.fillStyle = "rgba(2, 6, 23, 0.45)";
      for (let b = 0; b < 5; b++) {
        ctx.save();
        ctx.rotate((b * Math.PI * 2) / 5);
        ctx.beginPath();
        ctx.moveTo(0, -16);
        ctx.bezierCurveTo(bladeLength * 0.26, -bladeLength * 0.36, bladeLength * 0.42, -bladeLength * 0.72, bladeLength * 0.12, -bladeLength);
        ctx.bezierCurveTo(-bladeLength * 0.18, -bladeLength * 0.98, -bladeLength * 0.3, -bladeLength * 0.62, -bladeLength * 0.09, -bladeLength * 0.24);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();

      for (let b = 0; b < 5; b++) {
        ctx.save();
        const bAngle = (b * Math.PI * 2) / 5;
        ctx.rotate(bAngle);

        const worldAngle = st.propellerAngle + bAngle;
        const lampReflect = Math.max(0, Math.cos(worldAngle));

        const bladeGrad = ctx.createLinearGradient(-18, -14, 28, -bladeLength);
        bladeGrad.addColorStop(0, "#451a03");
        bladeGrad.addColorStop(0.25, "#92400e");
        bladeGrad.addColorStop(0.58, lampReflect > 0.45 ? "#f59e0b" : "#b45309");
        bladeGrad.addColorStop(0.84, lampReflect > 0.35 ? "#fde047" : "#d97706");
        bladeGrad.addColorStop(1, lampReflect > 0.35 ? "#fefce8" : "#facc15");

        ctx.fillStyle = bladeGrad;
        ctx.beginPath();
        ctx.moveTo(0, -16);
        ctx.bezierCurveTo(bladeLength * 0.26, -bladeLength * 0.36, bladeLength * 0.42, -bladeLength * 0.72, bladeLength * 0.12, -bladeLength);
        ctx.bezierCurveTo(-bladeLength * 0.18, -bladeLength * 0.98, -bladeLength * 0.3, -bladeLength * 0.62, -bladeLength * 0.09, -bladeLength * 0.24);
        ctx.closePath();
        ctx.fill();

        // Sculpted blade pitch bevel shadow on trailing half
        ctx.fillStyle = "rgba(69, 26, 3, 0.26)";
        ctx.beginPath();
        ctx.moveTo(0, -18);
        ctx.bezierCurveTo(-bladeLength * 0.04, -bladeLength * 0.45, -bladeLength * 0.16, -bladeLength * 0.74, bladeLength * 0.12, -bladeLength);
        ctx.bezierCurveTo(-bladeLength * 0.18, -bladeLength * 0.98, -bladeLength * 0.3, -bladeLength * 0.62, -bladeLength * 0.09, -bladeLength * 0.24);
        ctx.closePath();
        ctx.fill();

        // Machined metallic leading-edge highlight
        ctx.strokeStyle = `rgba(255, 255, 255, ${(0.34 + lampReflect * 0.46).toFixed(2)})`;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(2, -20);
        ctx.bezierCurveTo(bladeLength * 0.22, -bladeLength * 0.42, bladeLength * 0.34, -bladeLength * 0.7, bladeLength * 0.1, -bladeLength + 2);
        ctx.stroke();

        ctx.restore();
      }

      // Machined Propeller Hub Bossing Cone with Chamfered Cap
      const hubR = Math.max(19, targetRadius * 0.2);
      const hubGrad = ctx.createRadialGradient(-hubR * 0.28, -hubR * 0.28, 2, 0, 0, hubR);
      hubGrad.addColorStop(0, "#fefce8");
      hubGrad.addColorStop(0.35, "#f59e0b");
      hubGrad.addColorStop(0.75, "#92400e");
      hubGrad.addColorStop(1, "#271003");
      ctx.fillStyle = hubGrad;
      ctx.beginPath();
      ctx.arc(0, 0, hubR, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#fde68a";
      ctx.lineWidth = 1.4;
      ctx.stroke();

      // Inner bossing ring
      ctx.strokeStyle = "rgba(69, 26, 3, 0.55)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(0, 0, hubR * 0.45, 0, Math.PI * 2);
      ctx.stroke();

      // 6 Precision Stainless Hub Cap Bolts
      for (let bolt = 0; bolt < 6; bolt++) {
        const bRad = (bolt * Math.PI * 2) / 6;
        const bx = Math.cos(bRad) * (hubR * 0.68);
        const by = Math.sin(bRad) * (hubR * 0.68);
        ctx.fillStyle = "#451a03";
        ctx.beginPath();
        ctx.arc(bx + 0.6, by + 0.6, 2.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#fef9c3";
        ctx.beginPath();
        ctx.arc(bx, by, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore(); // end propeller
      ctx.restore(); // end translate(cx, cy)

      // 7. Live Bottom Phosphor Harmonic Resonance Oscilloscope
      const waveY = h - 20;
      const waveW = Math.min(w - 40, 420);
      const waveStartX = (w - waveW) / 2;
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const traceWave = () => {
        ctx.beginPath();
        for (let px = 0; px <= waveW; px += 4) {
          const tNorm = px / waveW;
          const envelope = Math.sin(tNorm * Math.PI);
          const carrier = Math.sin(tNorm * 22 + now * 0.012);
          const noise = Math.sin(tNorm * 68 - now * 0.025) * st.waveJitter;
          const amp = (8 + (st.torque / 100) * 4) * envelope;
          const wy = waveY + (carrier + noise) * amp;
          if (px === 0) ctx.moveTo(waveStartX + px, wy);
          else ctx.lineTo(waveStartX + px, wy);
        }
      };
      ctx.strokeStyle = st.combo >= 5 ? "rgba(250, 204, 21, 0.32)" : "rgba(56, 189, 248, 0.28)";
      ctx.lineWidth = 6;
      traceWave();
      ctx.stroke();
      ctx.strokeStyle = st.combo >= 5 ? "#fef08a" : "#7dd3fc";
      ctx.lineWidth = 1.8;
      traceWave();
      ctx.stroke();
      ctx.restore();

      drawAtmosphericOverlay(ctx, w, h, { vignette: 0.26 });

      // 8. World & Screen FX (Rings, Sparks, Popups, Flash)
      fx.renderWorldFX(ctx);
      fx.renderScreenFX(ctx, w, h);

      ctx.restore();
      animId = requestAnimationFrame(loop);
    };

    animId = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(animId);
      ro.disconnect();
    };
  }, []);

  return (
    <div className="w-full h-full flex-1 min-h-0 flex flex-col select-none font-hd bg-slate-950 rounded-xl lg:rounded-2xl overflow-hidden text-white">
      {/* Header */}
      <div className="w-full bg-slate-900 border-b border-slate-800 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-amber-500 to-yellow-600 flex items-center justify-center shadow-md shadow-amber-500/20 shrink-0">
            <Cog className="w-4 h-4 text-slate-950" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-xs sm:text-sm font-black text-white">프로펠러 축계 얼라인먼트</h3>
              <span className="text-[11px] font-bold text-amber-400 tabular-nums border-l border-slate-700 pl-2">
                {rpm} RPM
              </span>
              {overdrive && gameState === "PLAYING" && (
                <span className="text-[10px] font-black text-amber-300 flex items-center gap-0.5">
                  <Flame className="w-3 h-3 text-amber-400" />
                  OVERDRIVE x2
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs font-semibold">
          {combo >= 2 && gameState === "PLAYING" && (
            <div className="bg-amber-500/20 border border-amber-400/40 px-2.5 py-1 rounded-lg text-amber-300 font-black tabular-nums">
              {combo} COMBO
            </div>
          )}

          <div className="bg-slate-800/90 px-2.5 py-1 rounded-lg border border-slate-700/70 tabular-nums">
            <span className={`font-bold ${timeLeft <= 10 ? "text-rose-400" : "text-slate-200"}`}>
              {timeLeft}초
            </span>
          </div>

          <div className="bg-slate-800/90 px-3 py-1 rounded-lg border border-amber-500/30 flex items-center gap-1.5">
            <Award className="w-3.5 h-3.5 text-amber-400" />
            <span className="font-black text-amber-400 tabular-nums">{score.toLocaleString()}점</span>
          </div>

          <button
            onClick={toggleSound}
            className="p-1.5 bg-slate-800 hover:bg-slate-700 rounded-lg border border-slate-700 text-slate-300 active:scale-95 cursor-pointer"
            title={isMuted ? "소리 켜기" : "음소거"}
          >
            {isMuted ? (
              <VolumeX className="w-3.5 h-3.5 text-rose-400" />
            ) : (
              <Volume2 className="w-3.5 h-3.5 text-emerald-400" />
            )}
          </button>
        </div>
      </div>

      {/* Main Canvas Viewport */}
      <div
        ref={wrapRef}
        onPointerDown={handleTuneAction}
        className="w-full relative flex-1 min-h-0 bg-slate-950 overflow-hidden cursor-pointer touch-none"
      >
        <canvas ref={canvasRef} className="w-full h-full block" />

        {/* Ready Overlay */}
        {gameState === "READY" && (
          <div
            onPointerDown={(e) => e.stopPropagation()}
            className="absolute inset-0 bg-slate-950/90 backdrop-blur-md flex flex-col items-center justify-center p-4 sm:p-5 text-center z-20 overflow-y-auto cursor-default"
          >
            <GameIntroBackdrop gameId="propeller" />

            <div className="relative z-10 flex flex-col items-center w-full max-w-[500px]">
              <GameIntroBanner
                gameId="propeller"
                title="프로펠러 축계 리듬 정렬"
                subtitle="퍼져나가는 파동이 바깥 링과 겹칠 때 맞춰 체결률 100%를 달성하세요."
                icon={<Cog className="w-3.5 h-3.5" />}
              />

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 w-full mb-4 text-left">
                <div className="bg-slate-900/85 backdrop-blur-md border border-white/10 rounded-xl p-2.5 shadow-lg">
                  <div className="text-[11px] font-black text-sky-400 mb-0.5">클릭 · Space</div>
                  <div className="text-xs font-bold text-white">타이밍 튜닝</div>
                  <div className="text-[11px] text-slate-300 mt-0.5">링이 황금빛일 때 입력</div>
                </div>
                <div className="bg-slate-900/85 backdrop-blur-md border border-white/10 rounded-xl p-2.5 shadow-lg">
                  <div className="text-[11px] font-black text-amber-400 mb-0.5">★ 황금 파동</div>
                  <div className="text-xs font-bold text-white">점수·체결률 2배</div>
                  <div className="text-[11px] text-slate-300 mt-0.5">이중 황금 링 절대 사수</div>
                </div>
                <div className="bg-slate-900/85 backdrop-blur-md border border-white/10 rounded-xl p-2.5 shadow-lg">
                  <div className="text-[11px] font-black text-emerald-400 mb-0.5">5연속 콤보</div>
                  <div className="text-xs font-bold text-white">오버드라이브 x2</div>
                  <div className="text-[11px] text-slate-300 mt-0.5">100% 조기 달성 시 시간 보너스</div>
                </div>
              </div>

              <button
                onClick={(e) => {
                  e.stopPropagation();
                  startGame();
                }}
                className="px-7 py-2.5 bg-gradient-to-r from-amber-500 to-yellow-500 hover:from-amber-400 hover:to-yellow-400 text-slate-950 font-black text-sm rounded-xl shadow-lg shadow-amber-500/25 active:scale-95 transition-all flex items-center gap-2 cursor-pointer"
              >
                <Play className="w-4 h-4 fill-slate-950" />
                정렬 시작
              </button>
            </div>
          </div>
        )}

        {/* Game Over Overlay (Accurate Victory vs Timeout) */}
        {gameState === "GAMEOVER" && (
          <div className="absolute inset-0 bg-slate-950/88 backdrop-blur-md flex flex-col items-center justify-center p-5 text-center z-20 animate-in fade-in zoom-in-95 duration-200">
            <div
              className={`w-12 h-12 rounded-xl border flex items-center justify-center mb-2.5 ${
                endReason === "VICTORY"
                  ? "bg-amber-500/20 border-amber-500/40 text-amber-400"
                  : "bg-slate-800 border-slate-700 text-slate-300"
              }`}
            >
              <Award className="w-7 h-7" />
            </div>
            <span className="text-[10px] font-bold text-amber-400 tracking-widest uppercase mb-1">
              {endReason === "VICTORY" ? "ALIGNMENT COMPLETE" : "TIME EXPIRED"}
            </span>
            <h3 className="text-base sm:text-xl font-black text-white mb-1.5">
              {endReason === "VICTORY"
                ? "축계 정렬 100% 오차 제로 완료!"
                : `조율 시간 종료 (체결률 ${torqueProgress}%)`}
            </h3>
            <p className="text-slate-300 text-xs sm:text-[13px] mb-4 max-w-sm">
              {endReason === "VICTORY"
                ? `완벽한 공진 댐핑으로 주기관 90 RPM 전속 항해가 승인되었습니다. (잔여시간 보너스 포함)`
                : "제한 시간 내 100% 토크 체결을 달성하면 대형 보너스 점수를 획득할 수 있습니다."}
            </p>
            <div className="grid grid-cols-3 gap-2.5 mb-5 w-full max-w-sm">
              <div className="bg-slate-900 border border-slate-800 px-3 py-2 rounded-xl">
                <span className="text-[10px] text-slate-400 block">최종 점수</span>
                <span className="text-base font-black text-amber-400 tabular-nums">
                  {score.toLocaleString()}
                </span>
              </div>
              <div className="bg-slate-900 border border-slate-800 px-3 py-2 rounded-xl">
                <span className="text-[10px] text-slate-400 block">최종 체결률</span>
                <span className="text-base font-black text-emerald-400 tabular-nums">
                  {torqueProgress}%
                </span>
              </div>
              <div className="bg-slate-900 border border-slate-800 px-3 py-2 rounded-xl">
                <span className="text-[10px] text-slate-400 block">최대 콤보</span>
                <span className="text-base font-black text-white tabular-nums">{maxCombo}</span>
              </div>
            </div>
            <button
              onClick={(e) => {
                e.stopPropagation();
                startGame();
              }}
              className="px-6 py-2.5 bg-gradient-to-r from-amber-500 to-yellow-500 hover:from-amber-400 hover:to-yellow-400 text-slate-950 font-black text-sm rounded-xl active:scale-95 transition-all flex items-center gap-2 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              다시 조율하기
            </button>
          </div>
        )}
      </div>

      {/* Bottom Torque Progress Bar & Action Button */}
      <div className="w-full flex flex-col sm:flex-row items-center gap-3 bg-slate-900 border-t border-slate-800 px-3.5 py-2 shrink-0">
        <div className="flex-1 w-full">
          <div className="flex justify-between items-center text-[11px] mb-1 font-semibold">
            <span className="text-slate-300">토크 볼트 체결률 (Torque Calibration)</span>
            <span className="text-amber-400 font-black tabular-nums">{torqueProgress}% / 100%</span>
          </div>
          <div className="w-full h-2.5 bg-slate-800 rounded-full overflow-hidden p-0.5 border border-slate-700">
            <div
              className="h-full bg-gradient-to-r from-amber-500 via-yellow-400 to-emerald-400 rounded-full transition-all duration-150"
              style={{ width: `${torqueProgress}%` }}
            />
          </div>
        </div>

        <button
          onClick={handleTuneAction}
          disabled={gameState !== "PLAYING"}
          className="w-full sm:w-auto px-5 py-2 bg-gradient-to-r from-amber-500 to-yellow-500 hover:from-amber-400 hover:to-yellow-400 text-slate-950 font-black text-xs sm:text-sm rounded-lg shadow-sm active:scale-95 transition-all flex items-center justify-center gap-2 shrink-0 disabled:opacity-45 cursor-pointer"
        >
          <Zap className="w-3.5 h-3.5 fill-slate-950" />
          타이밍 튜닝 [SPACE]
        </button>
      </div>
    </div>
  );
}
