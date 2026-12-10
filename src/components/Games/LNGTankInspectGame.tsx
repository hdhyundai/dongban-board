import React, { useEffect, useRef, useState, useCallback } from "react";
import { GameIntroBackdrop, GameIntroBanner } from "./GameIntroVisuals";
import {
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
  Scan,
  Zap,
  Award,
  Radio,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import confetti from "canvas-confetti";
import { gameAudio } from "../../lib/gameSounds";
import { getGameCanvasFont } from "../../lib/gameFonts";
import { CanvasFXManager, setupHiDPICanvas } from "../../lib/gameEffects";
import {
  drawAtmosphericOverlay,
  getCorrugatedInvarPattern,
} from "../../lib/gameGraphics";

interface LNGTankInspectGameProps {
  onFinish: (score: number) => void;
}

type DefectType = "crack" | "pore" | "leak";
type FreqType = 120 | 240 | 480;

interface ActiveDefect {
  id: number;
  x: number;
  y: number;
  type: DefectType;
  requiredFreq: FreqType;
  radius: number;
  spawnTime: number;
  maxLifetime: number;
  currentLife: number;
  angle: number;
  isGolden: boolean;
}

interface LaserBeam {
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  color: string;
  alpha: number;
  width: number;
}

interface HealMark {
  x: number;
  y: number;
  color: string;
  life: number;
  maxLife: number;
}

interface FrostMote {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
}

const FREQ_ORDER: FreqType[] = [120, 240, 480];

function getFreqColor(freq: FreqType): string {
  return freq === 120 ? "#06b6d4" : freq === 240 ? "#f59e0b" : "#f43f5e";
}

export default function LNGTankInspectGame({ onFinish }: LNGTankInspectGameProps) {
  const canvasWrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fxRef = useRef<CanvasFXManager>(new CanvasFXManager());

  const [gameState, setGameState] = useState<"READY" | "PLAYING" | "GAMEOVER">("READY");
  const [endReason, setEndReason] = useState<"CLEAR" | "BREACH">("CLEAR");
  const [score, setScore] = useState(0);
  const [timeLeft, setTimeLeft] = useState(45);
  const [stage, setStage] = useState(1);
  const [activeFreq, setActiveFreq] = useState<FreqType>(120);
  const [combo, setCombo] = useState(0);
  const [empCharge, setEmpCharge] = useState(0); // 0..100
  const [tankBreachLevel, setTankBreachLevel] = useState(0); // 0..100
  const [clearedCount, setClearedCount] = useState(0);
  const [isMuted, setIsMuted] = useState(gameAudio.getMuted());
  const [stageBanner, setStageBanner] = useState<{ text: string; color: string } | null>(null);

  const stateRef = useRef({
    isPlaying: false,
    w: 720,
    h: 420,
    dpr: 1,
    score: 0,
    stage: 1,
    timeLeft: 45,
    combo: 0,
    maxCombo: 0,
    shotsFired: 0,
    shotsHit: 0,
    empCharge: 0,
    breach: 0,
    clearedCount: 0,
    mouseX: 360,
    mouseY: 200,
    activeFreq: 120 as FreqType,
    defects: [] as ActiveDefect[],
    lasers: [] as LaserBeam[],
    heals: [] as HealMark[],
    frost: [] as FrostMote[],
    nextSpawnTimer: 0.45,
    idCounter: 1,
    scanY: 0,
    reticleSpin: 0,
    bannerTimer: 0,
  });

  const finishGame = useCallback(
    (reason: "CLEAR" | "BREACH") => {
      const s = stateRef.current;
      if (!s.isPlaying) return;
      s.isPlaying = false;
      setEndReason(reason);
      setGameState("GAMEOVER");
      setScore(s.score);
      setClearedCount(s.clearedCount);
      setTankBreachLevel(Math.round(s.breach));
      onFinish(s.score);

      if (reason === "CLEAR") {
        gameAudio.playVictory();
        confetti({ particleCount: 75, spread: 70, origin: { y: 0.6 } });
      } else {
        gameAudio.playGameOver();
      }
    },
    [onFinish]
  );

  const toggleSound = (e: React.MouseEvent) => {
    e.stopPropagation();
    const muted = gameAudio.toggleMute();
    setIsMuted(muted);
  };

  const switchFrequency = useCallback((freq: FreqType) => {
    stateRef.current.activeFreq = freq;
    setActiveFreq(freq);
    gameAudio.playClick();
  }, []);

  const cycleFrequency = useCallback(
    (dir: 1 | -1 = 1) => {
      const cur = stateRef.current.activeFreq;
      const idx = FREQ_ORDER.indexOf(cur);
      const next = FREQ_ORDER[(idx + dir + FREQ_ORDER.length) % FREQ_ORDER.length];
      switchFrequency(next);
    },
    [switchFrequency]
  );

  const triggerEmpSweep = useCallback(() => {
    const s = stateRef.current;
    const fx = fxRef.current;
    if (!s.isPlaying || s.empCharge < 100) return;

    s.empCharge = 0;
    setEmpCharge(0);

    const turretX = s.w / 2;
    const turretY = s.h - 14;
    const targets = [...s.defects];
    s.defects = [];

    gameAudio.playEmp();
    fx.triggerShake(9, 0.32);
    fx.triggerFlash("#38bdf8", 0.34);
    fx.triggerHitStop(0.055);
    fx.addRing(turretX, turretY, Math.max(s.w, s.h) * 1.05, "#38bdf8", {
      startRadius: 24,
      lineWidth: 5,
      duration: 0.65,
    });

    if (targets.length === 0) {
      s.breach = Math.max(0, s.breach - 15);
      setTankBreachLevel(Math.round(s.breach));
      fx.addPopup(s.w / 2, s.h / 2 - 20, "EMP 냉각 실드!", "#38bdf8", {
        subtext: "위험도 -15% 감소",
        scale: 1.2,
      });
      return;
    }

    let totalBonus = 0;
    targets.forEach((d) => {
      s.combo += 1;
      s.maxCombo = Math.max(s.maxCombo, s.combo);
      s.clearedCount += 1;
      const mult = Math.min(s.combo, 6);
      const pts = Math.round((d.isGolden ? 900 : 450) * mult);
      totalBonus += pts;

      s.lasers.push({
        startX: turretX,
        startY: turretY,
        targetX: d.x,
        targetY: d.y,
        color: "#38bdf8",
        alpha: 1,
        width: 4.5,
      });
      s.heals.push({ x: d.x, y: d.y, color: "#34d399", life: 0.9, maxLife: 0.9 });
      fx.addRing(d.x, d.y, 48, "#38bdf8", { lineWidth: 3 });
      fx.burstSparks(d.x, d.y, 16, ["#38bdf8", "#fef08a", "#ffffff"], {
        speedMin: 80,
        speedMax: 240,
        gravity: 40,
      });
      fx.addPopup(d.x, d.y - 10, `+${pts.toLocaleString()}`, "#38bdf8", { scale: 0.95 });
    });

    s.score += totalBonus;
    s.breach = Math.max(0, s.breach - 12);
    setScore(s.score);
    setCombo(s.combo);
    setClearedCount(s.clearedCount);
    setTankBreachLevel(Math.round(s.breach));

    fx.addPopup(s.w / 2, s.h * 0.36, `EMP 일괄 격파 x${targets.length}!`, "#fef08a", {
      subtext: `+${totalBonus.toLocaleString()}점 · 위험도 -12%`,
      scale: 1.3,
      duration: 1.2,
    });
  }, []);

  const spawnDefect = (w: number, h: number) => {
    const s = stateRef.current;
    if (s.defects.length >= 6 + s.stage * 2) return;

    const types: Array<{ type: DefectType; freq: FreqType }> = [
      { type: "crack", freq: 120 },
      { type: "pore", freq: 240 },
      { type: "leak", freq: 480 },
    ];
    const picked = types[Math.floor(Math.random() * types.length)];
    const isGolden = Math.random() < 0.14;

    const marginX = Math.max(54, w * 0.11);
    const marginTop = 76;
    const marginBottom = 64;

    // Avoid spawning directly on top of another defect
    let x = marginX + Math.random() * Math.max(40, w - marginX * 2);
    let y = marginTop + Math.random() * Math.max(40, h - marginTop - marginBottom);
    for (let attempt = 0; attempt < 8; attempt++) {
      const tooClose = s.defects.some((d) => Math.hypot(d.x - x, d.y - y) < 62);
      if (!tooClose) break;
      x = marginX + Math.random() * Math.max(40, w - marginX * 2);
      y = marginTop + Math.random() * Math.max(40, h - marginTop - marginBottom);
    }

    s.defects.push({
      id: s.idCounter++,
      x,
      y,
      type: picked.type,
      requiredFreq: picked.freq,
      radius: isGolden ? 23 : 20 + Math.random() * 5,
      spawnTime: performance.now(),
      maxLifetime: Math.max(2.3, 4.7 - s.stage * 0.65),
      currentLife: 0,
      angle: Math.random() * Math.PI * 2,
      isGolden,
    });
  };

  const startGame = () => {
    const s = stateRef.current;
    fxRef.current.reset();
    s.isPlaying = true;
    s.score = 0;
    s.stage = 1;
    s.timeLeft = 45;
    s.combo = 0;
    s.maxCombo = 0;
    s.shotsFired = 0;
    s.shotsHit = 0;
    s.empCharge = 0;
    s.breach = 0;
    s.clearedCount = 0;
    s.defects = [];
    s.lasers = [];
    s.heals = [];
    s.activeFreq = 120;
    s.nextSpawnTimer = 0.35;
    s.bannerTimer = 0;

    setScore(0);
    setTimeLeft(45);
    setStage(1);
    setCombo(0);
    setEmpCharge(0);
    setTankBreachLevel(0);
    setClearedCount(0);
    setActiveFreq(120);
    setStageBanner(null);
    setGameState("PLAYING");

    gameAudio.playStart();
  };

  // Countdown timer & Stage progression
  useEffect(() => {
    if (gameState !== "PLAYING") return;
    const interval = setInterval(() => {
      const s = stateRef.current;
      if (!s.isPlaying) return;
      s.timeLeft -= 1;
      setTimeLeft(s.timeLeft);

      if (s.timeLeft === 30 && s.stage === 1) {
        s.stage = 2;
        setStage(2);
        s.bannerTimer = 2.6;
        setStageBanner({ text: "STAGE 2 · 극저온(-163°C) 수축 스트레스 급증", color: "#38bdf8" });
        gameAudio.playPowerup();
      } else if (s.timeLeft === 15 && s.stage === 2) {
        s.stage = 3;
        setStage(3);
        s.bannerTimer = 2.6;
        setStageBanner({ text: "STAGE 3 · 초정밀 헬륨 누설 비상 검사!", color: "#f43f5e" });
        gameAudio.playFever();
      }

      if (s.timeLeft <= 0) {
        clearInterval(interval);
        finishGame("CLEAR");
      }
    }, 1000);
    return () => clearInterval(interval);
  }, [gameState, finishGame]);

  // Keyboard shortcuts: 1/2/3, Space cycle, Q EMP
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (!stateRef.current.isPlaying) return;
      if (e.key === "1") switchFrequency(120);
      else if (e.key === "2") switchFrequency(240);
      else if (e.key === "3") switchFrequency(480);
      else if (e.code === "Space") {
        e.preventDefault();
        cycleFrequency(1);
      } else if (e.key === "q" || e.key === "Q" || e.key === "e" || e.key === "E") {
        e.preventDefault();
        triggerEmpSweep();
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [switchFrequency, cycleFrequency, triggerEmpSweep]);

  // Main Canvas Render & Resize Loop
  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = canvasWrapRef.current;
    if (!canvas || !wrap) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const initFrost = (w: number, h: number) => {
      const arr: FrostMote[] = [];
      for (let i = 0; i < 36; i++) {
        arr.push({
          x: Math.random() * w,
          y: Math.random() * h,
          vx: (Math.random() - 0.5) * 14,
          vy: 10 + Math.random() * 18,
          size: 1 + Math.random() * 2.2,
          alpha: 0.15 + Math.random() * 0.35,
        });
      }
      stateRef.current.frost = arr;
    };

    const syncSize = () => {
      const rect = wrap.getBoundingClientRect();
      if (rect.width < 60 || rect.height < 60) return;
      const { w, h, dpr } = setupHiDPICanvas(canvas, rect.width, rect.height, 2);
      stateRef.current.w = w;
      stateRef.current.h = h;
      stateRef.current.dpr = dpr;
      if (stateRef.current.frost.length === 0) initFrost(w, h);
    };

    syncSize();
    const ro = new ResizeObserver(syncSize);
    ro.observe(wrap);

    let animId = 0;
    let lastTime = performance.now();

    const render = (now: number) => {
      const rawDt = Math.min((now - lastTime) / 1000, 0.06);
      lastTime = now;
      const fx = fxRef.current;
      const dt = fx.step(rawDt);
      const s = stateRef.current;
      const { w, h, dpr } = s;

      // Ambient updates
      s.scanY = (s.scanY + rawDt * 105) % (h + 80);
      s.reticleSpin += rawDt * 1.4;
      if (s.bannerTimer > 0) {
        s.bannerTimer = Math.max(0, s.bannerTimer - rawDt);
        if (s.bannerTimer === 0) setStageBanner(null);
      }

      for (const fm of s.frost) {
        fm.x += fm.vx * rawDt;
        fm.y += fm.vy * rawDt;
        if (fm.y > h + 5) {
          fm.y = -5;
          fm.x = Math.random() * w;
        }
        if (fm.x < -5) fm.x = w + 5;
        if (fm.x > w + 5) fm.x = -5;
      }

      if (s.isPlaying && dt > 0) {
        // Spawn defects
        s.nextSpawnTimer -= dt;
        if (s.nextSpawnTimer <= 0) {
          spawnDefect(w, h);
          s.nextSpawnTimer = Math.max(0.42, 1.18 - s.stage * 0.24 + Math.random() * 0.34);
        }

        // Update active defects
        for (let i = s.defects.length - 1; i >= 0; i--) {
          const d = s.defects[i];
          d.currentLife += dt;
          if (d.currentLife >= d.maxLifetime) {
            s.breach = Math.min(100, s.breach + 16);
            s.combo = 0;
            s.score = Math.max(0, s.score - 100);
            setCombo(0);
            setTankBreachLevel(Math.round(s.breach));
            setScore(s.score);

            fx.triggerShake(8, 0.25);
            fx.triggerFlash("#ef4444", 0.25);
            fx.addRing(d.x, d.y, 52, "#ef4444", { lineWidth: 3.5 });
            fx.burstSparks(d.x, d.y, 16, ["#ef4444", "#fb923c", "#ffffff"], {
              speedMin: 60,
              speedMax: 190,
            });
            fx.addPopup(d.x, d.y, "BREACH! -100", "#f87171", {
              subtext: "누설 위험도 +16%",
              scale: 1.05,
            });
            gameAudio.playHit();

            s.defects.splice(i, 1);

            if (s.breach >= 100) {
              finishGame("BREACH");
              break;
            }
          }
        }
      }

      // Fade lasers & heal marks
      for (let i = s.lasers.length - 1; i >= 0; i--) {
        s.lasers[i].alpha -= rawDt * 4.8;
        if (s.lasers[i].alpha <= 0) s.lasers.splice(i, 1);
      }
      for (let i = s.heals.length - 1; i >= 0; i--) {
        s.heals[i].life -= rawDt;
        if (s.heals[i].life <= 0) s.heals.splice(i, 1);
      }

      // ================== DRAW ==================
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const shake = fx.getShakeOffset();
      ctx.translate(shake.x, shake.y);

      // 1 & 2. Authentic 3D Embossed GTT Mark-III Corrugated Stainless-Steel Invar Membrane
      const invarPat = getCorrugatedInvarPattern(ctx);
      ctx.fillStyle = invarPat || "#0c1b2e";
      ctx.fillRect(-10, -10, w + 20, h + 20);

      // Cryogenic overhead cold-lamp metallic sheen across corrugated stainless tank wall
      const coldSheen = ctx.createRadialGradient(w * 0.5, h * 0.25, 24, w * 0.5, h * 0.45, Math.max(w, h) * 0.78);
      coldSheen.addColorStop(0, "rgba(186, 230, 253, 0.16)");
      coldSheen.addColorStop(0.55, "rgba(14, 116, 144, 0.05)");
      coldSheen.addColorStop(1, "rgba(2, 6, 23, 0.52)");
      ctx.fillStyle = coldSheen;
      ctx.fillRect(-10, -10, w + 20, h + 20);

      // 3. Sweeping NDT LiDAR Scanline
      const scanTop = s.scanY - 40;
      const scanGrad = ctx.createLinearGradient(0, scanTop - 36, 0, scanTop + 4);
      scanGrad.addColorStop(0, "rgba(16, 185, 129, 0)");
      scanGrad.addColorStop(0.85, "rgba(16, 185, 129, 0.08)");
      scanGrad.addColorStop(1, "rgba(52, 211, 153, 0.28)");
      ctx.fillStyle = scanGrad;
      ctx.fillRect(0, scanTop - 36, w, 40);

      // 4. Drifting Cryogenic Frost Motes
      for (const fm of s.frost) {
        ctx.fillStyle = `rgba(186, 230, 253, ${fm.alpha})`;
        ctx.beginPath();
        ctx.arc(fm.x, fm.y, fm.size, 0, Math.PI * 2);
        ctx.fill();
      }

      // 5. Breach Danger Edge Vignette
      if (s.breach > 35) {
        const dangerAlpha = ((s.breach - 35) / 65) * (0.28 + Math.sin(now * 0.008) * 0.08);
        const vig = ctx.createRadialGradient(w / 2, h / 2, w * 0.25, w / 2, h / 2, w * 0.72);
        vig.addColorStop(0, "rgba(239, 68, 68, 0)");
        vig.addColorStop(1, `rgba(239, 68, 68, ${dangerAlpha})`);
        ctx.fillStyle = vig;
        ctx.fillRect(0, 0, w, h);
      }

      // 6. Weld-Seal Heal Marks
      for (const hm of s.heals) {
        const a = Math.max(0, hm.life / hm.maxLife);
        ctx.save();
        ctx.globalAlpha = a * 0.7;
        ctx.strokeStyle = hm.color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(hm.x, hm.y, 12 + (1 - a) * 10, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(hm.x - 5, hm.y);
        ctx.lineTo(hm.x - 1, hm.y + 4);
        ctx.lineTo(hm.x + 6, hm.y - 4);
        ctx.stroke();
        ctx.restore();
      }

      // 7. Hover Lock-on Detection
      let hoveredDefect: ActiveDefect | null = null;
      if (s.isPlaying) {
        for (let i = s.defects.length - 1; i >= 0; i--) {
          const d = s.defects[i];
          if (Math.hypot(s.mouseX - d.x, s.mouseY - d.y) <= d.radius + 16) {
            hoveredDefect = d;
            break;
          }
        }
      }

      // 8. Active Defects
      for (const d of s.defects) {
        const lifeRatio = Math.min(1, d.currentLife / d.maxLifetime);
        const pulse = 1 + Math.sin(now * 0.011 + d.id) * 0.14;
        const defectColor = getFreqColor(d.requiredFreq);
        const isMatchedFreq = d.requiredFreq === s.activeFreq;
        const isHovered = hoveredDefect?.id === d.id;

        ctx.save();

        // Golden aura if rare precision defect
        if (d.isGolden) {
          const goldGrad = ctx.createRadialGradient(d.x, d.y, 4, d.x, d.y, d.radius * 2.1);
          goldGrad.addColorStop(0, "rgba(250, 204, 21, 0.55)");
          goldGrad.addColorStop(0.6, "rgba(250, 204, 21, 0.18)");
          goldGrad.addColorStop(1, "rgba(250, 204, 21, 0)");
          ctx.fillStyle = goldGrad;
          ctx.beginPath();
          ctx.arc(d.x, d.y, d.radius * 2.1, 0, Math.PI * 2);
          ctx.fill();
        }

        // Glow halo
        const grad = ctx.createRadialGradient(d.x, d.y, 2, d.x, d.y, d.radius * pulse * 1.65);
        grad.addColorStop(0, defectColor);
        grad.addColorStop(0.5, `${defectColor}75`);
        grad.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(d.x, d.y, d.radius * pulse * 1.65, 0, Math.PI * 2);
        ctx.fill();

        // Subtle inner plate
        ctx.fillStyle = "rgba(15, 23, 42, 0.62)";
        ctx.beginPath();
        ctx.arc(d.x, d.y, d.radius - 2, 0, Math.PI * 2);
        ctx.fill();

        // Match indicator dashed halo when current laser frequency matches
        if (isMatchedFreq) {
          ctx.strokeStyle = isHovered ? "#ffffff" : `${defectColor}cc`;
          ctx.lineWidth = isHovered ? 2.5 : 1.5;
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.arc(d.x, d.y, d.radius + 12, now * 0.003, now * 0.003 + Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
        }

        // Urgency countdown arc
        ctx.strokeStyle = lifeRatio > 0.7 ? "#ef4444" : d.isGolden ? "#facc15" : "#e2e8f0";
        ctx.lineWidth = 3;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.arc(
          d.x,
          d.y,
          d.radius + 5,
          -Math.PI / 2,
          -Math.PI / 2 + (1 - lifeRatio) * Math.PI * 2
        );
        ctx.stroke();

        // Core anomaly symbol
        ctx.strokeStyle = d.isGolden ? "#fef08a" : "#ffffff";
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        if (d.type === "crack") {
          ctx.moveTo(d.x - 10, d.y - 6);
          ctx.lineTo(d.x - 3, d.y + 4);
          ctx.lineTo(d.x + 3, d.y - 5);
          ctx.lineTo(d.x + 10, d.y + 6);
        } else if (d.type === "pore") {
          ctx.arc(d.x, d.y, 7, 0, Math.PI * 2);
          ctx.moveTo(d.x + 2.5, d.y);
          ctx.arc(d.x, d.y, 2.5, 0, Math.PI * 2);
        } else {
          // Helium gas leak radiating chevrons
          ctx.moveTo(d.x, d.y - 9);
          ctx.lineTo(d.x + 8.5, d.y + 7);
          ctx.lineTo(d.x - 8.5, d.y + 7);
          ctx.closePath();
        }
        ctx.stroke();

        // Frequency badge above defect
        const label = d.isGolden ? `★${d.requiredFreq}` : `${d.requiredFreq}kHz`;
        const badgeW = 54;
        const badgeH = 16;
        const bx = d.x - badgeW / 2;
        const by = d.y - d.radius - 23;
        ctx.fillStyle = "rgba(2, 6, 23, 0.9)";
        ctx.fillRect(bx, by, badgeW, badgeH);
        ctx.strokeStyle = d.isGolden ? "#facc15" : defectColor;
        ctx.lineWidth = 1.2;
        ctx.strokeRect(bx, by, badgeW, badgeH);

        ctx.fillStyle = d.isGolden ? "#fde047" : defectColor;
        ctx.font = getGameCanvasFont(10, "bold", true);
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(label, d.x, by + badgeH / 2 + 0.5);

        ctx.restore();
      }

      // 9. Additive Volumetric Plasma NDT Laser Beams
      for (const l of s.lasers) {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.lineCap = "round";

        // Outer volumetric bloom
        ctx.strokeStyle = l.color;
        ctx.lineWidth = l.width * 3.2;
        ctx.globalAlpha = Math.max(0, l.alpha * 0.32);
        ctx.beginPath();
        ctx.moveTo(l.startX, l.startY);
        ctx.lineTo(l.targetX, l.targetY);
        ctx.stroke();

        // Core plasma beam
        ctx.globalAlpha = Math.max(0, l.alpha);
        ctx.strokeStyle = l.color;
        ctx.lineWidth = l.width;
        ctx.beginPath();
        ctx.moveTo(l.startX, l.startY);
        ctx.lineTo(l.targetX, l.targetY);
        ctx.stroke();

        // Hot white filament
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = Math.max(1.2, l.width * 0.45);
        ctx.beginPath();
        ctx.moveTo(l.startX, l.startY);
        ctx.lineTo(l.targetX, l.targetY);
        ctx.stroke();

        // Impact lens flare burst
        const flare = ctx.createRadialGradient(l.targetX, l.targetY, 1, l.targetX, l.targetY, 16 * l.alpha);
        flare.addColorStop(0, "#ffffff");
        flare.addColorStop(0.4, l.color);
        flare.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = flare;
        ctx.beginPath();
        ctx.arc(l.targetX, l.targetY, Math.max(1, 16 * l.alpha), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // 10. Precision Bottom-Center Metallic NDT Laser Emitter Turret
      const turretX = w / 2;
      const turretY = h - 8;
      const aimAngle = Math.atan2(s.mouseY - turretY, s.mouseX - turretX);
      const activeColor = getFreqColor(s.activeFreq);

      ctx.save();
      ctx.translate(turretX, turretY);
      // Machined armored dome base mount
      const baseGrad = ctx.createRadialGradient(-5, -8, 3, 0, 0, 26);
      baseGrad.addColorStop(0, "#64748b");
      baseGrad.addColorStop(0.55, "#1e293b");
      baseGrad.addColorStop(1, "#020617");
      ctx.fillStyle = baseGrad;
      ctx.strokeStyle = "#94a3b8";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(0, 0, 24, Math.PI, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Rotating laser optic barrel
      ctx.rotate(aimAngle);
      const barGrad = ctx.createLinearGradient(0, -6, 0, 6);
      barGrad.addColorStop(0, "#94a3b8");
      barGrad.addColorStop(0.5, "#334155");
      barGrad.addColorStop(1, "#0f172a");
      ctx.fillStyle = barGrad;
      ctx.strokeStyle = activeColor;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(0, -5.5, 26, 11, 2);
      ctx.fill();
      ctx.stroke();

      // Glowing optical emitter lens
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.fillStyle = activeColor;
      ctx.beginPath();
      ctx.arc(26, 0, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(26, 0, 2.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.restore();

      drawAtmosphericOverlay(ctx, w, h, { vignette: 0.25 });

      // 11. World FX (shockwaves & sparks)
      fx.renderWorldFX(ctx);

      // 12. Smart Targeting Reticle
      if (s.isPlaying) {
        const retColor = activeColor;
        const lockMatched = hoveredDefect && hoveredDefect.requiredFreq === s.activeFreq;
        const lockMismatch = hoveredDefect && hoveredDefect.requiredFreq !== s.activeFreq;

        ctx.save();
        ctx.translate(s.mouseX, s.mouseY);

        // Rotating segmented ring
        ctx.save();
        ctx.rotate(s.reticleSpin);
        ctx.strokeStyle = lockMismatch ? "#ef4444" : lockMatched ? "#34d399" : retColor;
        ctx.lineWidth = lockMatched ? 2.6 : 1.8;
        ctx.setLineDash([12, 8]);
        ctx.beginPath();
        ctx.arc(0, 0, lockMatched ? 24 : 28, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();

        // Crosshair ticks
        ctx.strokeStyle = retColor;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(-36, 0);
        ctx.lineTo(-14, 0);
        ctx.moveTo(14, 0);
        ctx.lineTo(36, 0);
        ctx.moveTo(0, -36);
        ctx.lineTo(0, -14);
        ctx.moveTo(0, 14);
        ctx.lineTo(0, 36);
        ctx.stroke();

        // Center dot
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(0, 0, 2.2, 0, Math.PI * 2);
        ctx.fill();

        // Status label below reticle
        ctx.font = getGameCanvasFont(10, "black", true);
        ctx.textAlign = "center";
        ctx.textBaseline = "top";
        if (lockMismatch && hoveredDefect) {
          ctx.fillStyle = "#f87171";
          ctx.fillText(`→ ${hoveredDefect.requiredFreq}kHz 전환!`, 0, 34);
        } else if (lockMatched) {
          ctx.fillStyle = "#34d399";
          ctx.fillText(`LOCK · ${s.activeFreq}kHz`, 0, 34);
        } else {
          ctx.fillStyle = retColor;
          ctx.fillText(`${s.activeFreq}kHz`, 0, 34);
        }

        ctx.restore();
      }

      // 13. Screen FX (flash + floating score popups)
      fx.renderScreenFX(ctx, w, h);

      ctx.restore();
      animId = requestAnimationFrame(render);
    };

    animId = requestAnimationFrame(render);
    return () => {
      cancelAnimationFrame(animId);
      ro.disconnect();
    };
  }, [finishGame]);

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    stateRef.current.mouseX = e.clientX - rect.left;
    stateRef.current.mouseY = e.clientY - rect.top;
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    if (!stateRef.current.isPlaying) return;
    cycleFrequency(e.deltaY > 0 ? 1 : -1);
  };

  const handleContextMenu = (e: React.MouseEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    if (stateRef.current.isPlaying) {
      cycleFrequency(1);
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button === 2) return; // Right-click handled by contextMenu for frequency cycle
    if (gameState !== "PLAYING" || !stateRef.current.isPlaying) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;

    const s = stateRef.current;
    const fx = fxRef.current;
    s.mouseX = mx;
    s.mouseY = my;
    s.shotsFired += 1;

    const currentFreq = s.activeFreq;
    const beamColor = getFreqColor(currentFreq);

    s.lasers.push({
      startX: s.w / 2,
      startY: s.h - 14,
      targetX: mx,
      targetY: my,
      color: beamColor,
      alpha: 1,
      width: 3.2,
    });
    gameAudio.playLaser(currentFreq);

    // Check hit on defects
    let hitFound = false;
    for (let i = s.defects.length - 1; i >= 0; i--) {
      const d = s.defects[i];
      const dist = Math.hypot(mx - d.x, my - d.y);

      if (dist <= d.radius + 16) {
        hitFound = true;
        if (d.requiredFreq === currentFreq) {
          s.shotsHit += 1;
          const reactionTime = (performance.now() - d.spawnTime) / 1000;
          const isInstant = reactionTime < 0.85;

          s.combo += 1;
          s.maxCombo = Math.max(s.maxCombo, s.combo);
          s.clearedCount += 1;

          const basePts = 360;
          const speedBonus = isInstant ? 480 : Math.round(Math.max(0, 280 - reactionTime * 75));
          const precisionBonus = Math.round(Math.max(0, 1 - dist / (d.radius + 16)) * 280);
          const goldMult = d.isGolden ? 2.5 : 1;
          const comboMult = Math.min(s.combo, 6);
          const totalEarned = Math.round((basePts + speedBonus + precisionBonus) * comboMult * goldMult);

          s.score += totalEarned;
          s.empCharge = Math.min(100, s.empCharge + (d.isGolden ? 30 : 17));

          if (d.isGolden) {
            s.breach = Math.max(0, s.breach - 15);
            setTankBreachLevel(Math.round(s.breach));
          }

          setScore(s.score);
          setCombo(s.combo);
          setClearedCount(s.clearedCount);
          setEmpCharge(Math.round(s.empCharge));

          // Juice
          s.heals.push({ x: d.x, y: d.y, color: "#34d399", life: 0.75, maxLife: 0.75 });
          fx.addRing(d.x, d.y, d.isGolden ? 64 : 44, d.isGolden ? "#facc15" : beamColor, {
            lineWidth: d.isGolden ? 4 : 2.6,
          });
          fx.burstSparks(
            d.x,
            d.y,
            d.isGolden ? 26 : 14,
            d.isGolden ? ["#facc15", "#fef08a", "#ffffff"] : [beamColor, "#34d399", "#ffffff"],
            { speedMin: 70, speedMax: 220, gravity: 55 }
          );

          if (d.isGolden) {
            fx.triggerHitStop(0.04);
            fx.triggerShake(5, 0.18);
            fx.addPopup(d.x, d.y - 12, `★ +${totalEarned.toLocaleString()}`, "#fde047", {
              subtext: "골든 정밀 보수 · 위험도 -15%",
              scale: 1.22,
            });
            gameAudio.playFever();
          } else if (isInstant) {
            fx.addPopup(d.x, d.y - 10, `⚡ +${totalEarned.toLocaleString()}`, "#34d399", {
              subtext: `INSTANT · x${comboMult}`,
              scale: 1.08,
            });
            gameAudio.playPerfect(Math.min(s.combo, 8));
          } else {
            fx.addPopup(d.x, d.y - 8, `+${totalEarned.toLocaleString()}`, beamColor, {
              subtext: s.combo >= 3 ? `${s.combo} COMBO` : undefined,
              scale: 0.96,
            });
            gameAudio.playPerfect(Math.min(s.combo, 8));
          }

          s.defects.splice(i, 1);
        } else {
          // Frequency mismatch
          s.combo = 0;
          s.score = Math.max(0, s.score - 60);
          setCombo(0);
          setScore(s.score);
          fx.triggerShake(5, 0.16);
          fx.addRing(d.x, d.y, 34, "#ef4444", { lineWidth: 2.5 });
          fx.addPopup(d.x, d.y - 10, `${d.requiredFreq}kHz 필요!`, "#f43f5e", {
            subtext: "주파수 불일치 (-60)",
            scale: 1.0,
          });
          gameAudio.playError();
        }
        break;
      }
    }

    if (!hitFound) {
      s.combo = 0;
      setCombo(0);
      fx.burstSparks(mx, my, 5, [beamColor, "#94a3b8"], {
        speedMin: 30,
        speedMax: 90,
        gravity: 40,
        lifeMin: 0.18,
        lifeMax: 0.3,
      });
    }
  };

  const accuracy =
    stateRef.current.shotsFired > 0
      ? Math.round((stateRef.current.shotsHit / stateRef.current.shotsFired) * 100)
      : 100;

  return (
    <div className="relative w-full h-full flex-1 min-h-0 flex flex-col bg-slate-950 rounded-xl lg:rounded-2xl overflow-hidden select-none font-hd text-white">
      {/* Canvas Viewport Container */}
      <div ref={canvasWrapRef} className="relative flex-1 w-full min-h-0 overflow-hidden">
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onWheel={handleWheel}
          onContextMenu={handleContextMenu}
          className="w-full h-full block cursor-none touch-none"
        />

        {/* Top HUD */}
        <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2 pointer-events-none z-10">
          <div className="flex items-center gap-2 flex-wrap">
            <div className="bg-slate-900/90 backdrop-blur-md border border-slate-700/80 rounded-xl px-3 py-1.5 shadow-lg flex items-center gap-2">
              <Scan className="w-4 h-4 text-emerald-400 shrink-0" />
              <span className="text-[11px] sm:text-xs font-black text-emerald-400 tracking-wide">
                STAGE {stage} · {stage === 1 ? "상온 기밀" : stage === 2 ? "극저온 수축" : "헬륨 진공"}
              </span>
              <span className="text-[11px] text-slate-300 font-bold tabular-nums border-l border-slate-700 pl-2">
                제거 {clearedCount}
              </span>
            </div>

            {combo >= 2 && (
              <div className="bg-emerald-500/20 border border-emerald-400/50 rounded-xl px-2.5 py-1 text-emerald-300 text-xs font-black tabular-nums">
                {combo} COMBO
              </div>
            )}

            {/* Breach Danger Meter */}
            <div className="bg-slate-900/90 border border-slate-700/80 rounded-xl px-2.5 py-1.5 flex items-center gap-2">
              <ShieldAlert
                className={`w-3.5 h-3.5 ${tankBreachLevel >= 60 ? "text-rose-400" : "text-slate-400"}`}
              />
              <div className="w-16 sm:w-20 h-2 bg-slate-800 rounded-full overflow-hidden">
                <div
                  className={`h-full transition-all duration-200 ${
                    tankBreachLevel >= 65
                      ? "bg-rose-500"
                      : tankBreachLevel >= 35
                      ? "bg-amber-400"
                      : "bg-emerald-400"
                  }`}
                  style={{ width: `${tankBreachLevel}%` }}
                />
              </div>
              <span
                className={`text-[10px] font-bold tabular-nums ${
                  tankBreachLevel >= 65 ? "text-rose-400" : "text-slate-300"
                }`}
              >
                {tankBreachLevel}%
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 pointer-events-auto">
            <div
              className={`bg-slate-900/90 border rounded-xl px-2.5 py-1.5 text-xs font-bold tabular-nums ${
                timeLeft <= 10
                  ? "border-rose-500/60 text-rose-400"
                  : "border-slate-700 text-slate-200"
              }`}
            >
              {timeLeft}초
            </div>

            <button
              onClick={toggleSound}
              className="p-2 bg-slate-900/90 hover:bg-slate-800 text-slate-300 rounded-xl border border-slate-700 shadow-md active:scale-95 cursor-pointer"
              title={isMuted ? "소리 켜기" : "음소거"}
            >
              {isMuted ? (
                <VolumeX className="w-3.5 h-3.5 text-rose-400" />
              ) : (
                <Volume2 className="w-3.5 h-3.5 text-emerald-400" />
              )}
            </button>

            <div className="bg-slate-900/95 border border-emerald-500/35 rounded-xl px-3.5 py-1.5 shadow-lg flex items-center gap-1.5">
              <Award className="w-3.5 h-3.5 text-emerald-400" />
              <span className="text-sm font-black text-emerald-400 tabular-nums">
                {score.toLocaleString()}점
              </span>
            </div>
          </div>
        </div>

        {/* Stage Transition Banner */}
        {stageBanner && gameState === "PLAYING" && (
          <div className="absolute top-16 left-1/2 -translate-x-1/2 pointer-events-none z-10 animate-in fade-in zoom-in-95 duration-200">
            <div
              className="px-4 py-1.5 rounded-xl font-black text-xs shadow-xl border bg-slate-950/90 backdrop-blur-md whitespace-nowrap"
              style={{ color: stageBanner.color, borderColor: `${stageBanner.color}66` }}
            >
              {stageBanner.text}
            </div>
          </div>
        )}

        {/* Start / Game Over Overlay */}
        {gameState !== "PLAYING" && (
          <div className="absolute inset-0 bg-slate-950/90 backdrop-blur-md flex flex-col items-center justify-center p-4 sm:p-5 z-20 text-center animate-in fade-in duration-200 overflow-y-auto">
            <GameIntroBackdrop gameId="lnginspect" />

            <div className="relative z-10 flex flex-col items-center w-full max-w-[500px]">
              {gameState === "READY" ? (
                <>
                  <GameIntroBanner
                    gameId="lnginspect"
                    title="LNG 화물창 레이저 검사"
                    subtitle="결함 색상에 맞는 주파수를 선택하고 클릭해 모두 제거하세요."
                    icon={<Scan className="w-3.5 h-3.5" />}
                  />

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 w-full mb-4 text-left">
                    <div className="bg-slate-900/85 backdrop-blur-md border border-white/10 rounded-xl p-2.5 shadow-lg">
                      <div className="text-[11px] font-black text-cyan-400 mb-0.5">1·2·3 / 휠 / 우클릭</div>
                      <div className="text-xs font-bold text-white">주파수 전환</div>
                      <div className="text-[11px] text-slate-300 mt-0.5">파랑120 · 주황240 · 빨강480</div>
                    </div>
                    <div className="bg-slate-900/85 backdrop-blur-md border border-white/10 rounded-xl p-2.5 shadow-lg">
                      <div className="text-[11px] font-black text-emerald-400 mb-0.5">결함 클릭</div>
                      <div className="text-xs font-bold text-white">색상 일치 시 격파</div>
                      <div className="text-[11px] text-slate-300 mt-0.5">★골든 결함은 점수 2.5배</div>
                    </div>
                    <div className="bg-slate-900/85 backdrop-blur-md border border-white/10 rounded-xl p-2.5 shadow-lg">
                      <div className="text-[11px] font-black text-amber-400 mb-0.5">Q (EMP 100%)</div>
                      <div className="text-xs font-bold text-white">전체 일괄 스캔</div>
                      <div className="text-[11px] text-slate-300 mt-0.5">화면의 모든 결함 즉시 제거</div>
                    </div>
                  </div>
                </>
              ) : (
                <>
                  <div
                    className={`w-14 h-14 rounded-2xl flex items-center justify-center mb-3 shadow-xl ${
                      endReason === "BREACH"
                        ? "bg-gradient-to-br from-rose-500 to-red-700 shadow-rose-500/20"
                        : "bg-gradient-to-br from-emerald-500 to-teal-600 shadow-emerald-500/20"
                    }`}
                  >
                    {endReason === "BREACH" ? (
                      <ShieldAlert className="w-7 h-7 text-white stroke-[2.2]" />
                    ) : (
                      <Scan className="w-7 h-7 text-white stroke-[2.5]" />
                    )}
                  </div>

                  <h3 className="text-lg sm:text-xl font-black text-white mb-3 tracking-tight">
                    {endReason === "CLEAR" ? "기밀 검사 합격 완료!" : "누설 임계치 초과"}
                  </h3>

                  <div className="grid grid-cols-3 gap-2.5 mb-5 w-full max-w-sm">
                    <div className="bg-slate-900/90 border border-slate-800 rounded-xl py-2.5 px-2">
                      <div className="text-[10px] text-slate-400">최종 점수</div>
                      <div className="text-base font-black text-emerald-400 tabular-nums">
                        {score.toLocaleString()}
                      </div>
                    </div>
                    <div className="bg-slate-900/90 border border-slate-800 rounded-xl py-2.5 px-2">
                      <div className="text-[10px] text-slate-400">제거 / 최대콤보</div>
                      <div className="text-base font-black text-white tabular-nums">
                        {clearedCount} / {stateRef.current.maxCombo}
                      </div>
                    </div>
                    <div className="bg-slate-900/90 border border-slate-800 rounded-xl py-2.5 px-2">
                      <div className="text-[10px] text-slate-400">명중률</div>
                      <div className="text-base font-black text-cyan-400 tabular-nums">{accuracy}%</div>
                    </div>
                  </div>
                </>
              )}

              <button
                onClick={startGame}
                className="px-7 py-2.5 bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-400 hover:to-teal-500 text-white font-black text-sm rounded-xl shadow-lg shadow-emerald-500/30 flex items-center gap-2 transition-all active:scale-95 cursor-pointer"
              >
                {gameState === "READY" ? (
                  <Play className="w-4 h-4 fill-current" />
                ) : (
                  <RotateCcw className="w-4 h-4" />
                )}
                <span>{gameState === "READY" ? "레이저 검사 시작" : "다시 검사"}</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Dedicated Bottom Frequency & EMP Control Bar */}
      <div className="px-3 py-2 bg-slate-900 border-t border-slate-800 shrink-0 z-10 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
          <button
            onClick={() => switchFrequency(120)}
            className={`px-2.5 sm:px-3 py-1.5 rounded-lg font-black text-xs flex items-center gap-1.5 transition-all active:scale-95 border cursor-pointer ${
              activeFreq === 120
                ? "bg-cyan-500 text-slate-950 border-cyan-300 shadow-[0_0_12px_rgba(6,182,212,0.5)]"
                : "bg-slate-800 text-cyan-400 border-slate-700 hover:bg-slate-700"
            }`}
          >
            <Radio className="w-3.5 h-3.5" />
            <span>[1] 120kHz 균열</span>
          </button>

          <button
            onClick={() => switchFrequency(240)}
            className={`px-2.5 sm:px-3 py-1.5 rounded-lg font-black text-xs flex items-center gap-1.5 transition-all active:scale-95 border cursor-pointer ${
              activeFreq === 240
                ? "bg-amber-500 text-slate-950 border-amber-300 shadow-[0_0_12px_rgba(245,158,11,0.5)]"
                : "bg-slate-800 text-amber-400 border-slate-700 hover:bg-slate-700"
            }`}
          >
            <Radio className="w-3.5 h-3.5" />
            <span>[2] 240kHz 기공</span>
          </button>

          <button
            onClick={() => switchFrequency(480)}
            className={`px-2.5 sm:px-3 py-1.5 rounded-lg font-black text-xs flex items-center gap-1.5 transition-all active:scale-95 border cursor-pointer ${
              activeFreq === 480
                ? "bg-rose-500 text-slate-950 border-rose-300 shadow-[0_0_12px_rgba(244,63,94,0.5)]"
                : "bg-slate-800 text-rose-400 border-slate-700 hover:bg-slate-700"
            }`}
          >
            <Radio className="w-3.5 h-3.5" />
            <span>[3] 480kHz 누설</span>
          </button>
        </div>

        {/* EMP Overcharge Sweep Trigger */}
        <div className="flex items-center gap-2">
          <button
            onClick={triggerEmpSweep}
            disabled={gameState !== "PLAYING" || empCharge < 100}
            className={`px-3 py-1.5 rounded-lg font-black text-xs flex items-center gap-1.5 border transition-all active:scale-95 ${
              empCharge >= 100 && gameState === "PLAYING"
                ? "bg-gradient-to-r from-sky-400 to-cyan-300 text-slate-950 border-sky-200 shadow-[0_0_14px_rgba(56,189,248,0.65)] cursor-pointer"
                : "bg-slate-800/80 text-slate-400 border-slate-700 cursor-not-allowed"
            }`}
          >
            {empCharge >= 100 ? (
              <Sparkles className="w-3.5 h-3.5" />
            ) : (
              <Zap className="w-3.5 h-3.5" />
            )}
            <span className="tabular-nums">
              {empCharge >= 100 ? "[Q] EMP 일괄 스캔!" : `EMP ${empCharge}%`}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
