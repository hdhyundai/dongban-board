import React, { useState, useEffect, useRef, useCallback } from "react";
import {
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
  Waves,
  AlertTriangle,
  Sparkles,
  Gauge,
  Compass,
} from "lucide-react";
import confetti from "canvas-confetti";
import { gameAudio } from "../../lib/gameSounds";
import { getGameCanvasFont } from "../../lib/gameFonts";
import { CanvasFXManager, setupHiDPICanvas } from "../../lib/gameEffects";

interface DockWaterGameProps {
  onFinish: (score: number) => void;
}

type ValveKey = "bowPort" | "bowStbd" | "sternPort" | "sternStbd";

export default function DockWaterGame({ onFinish }: DockWaterGameProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fxRef = useRef<CanvasFXManager>(new CanvasFXManager());

  const [gameState, setGameState] = useState<"READY" | "PLAYING" | "GAMEOVER" | "SUCCESS">("READY");
  const [score, setScore] = useState(0);
  const [waterLevel, setWaterLevel] = useState(0);
  const [shipAngle, setShipAngle] = useState(0);
  const [phase, setPhase] = useState<1 | 2 | 3>(1);
  const [isMuted, setIsMuted] = useState(gameAudio.getMuted());
  const [surgeAlert, setSurgeAlert] = useState<string | null>(null);

  const [valves, setValves] = useState<Record<ValveKey, boolean>>({
    bowPort: false,
    bowStbd: false,
    sternPort: false,
    sternStbd: false,
  });

  const stateRef = useRef({
    isPlaying: false,
    w: 720,
    h: 380,
    dpr: 1,
    waterLevel: 0,
    angle: 0, // +angle = tilted RIGHT (Starboard), -angle = tilted LEFT (Port)
    angularVelocity: 0,
    valves: { bowPort: false, bowStbd: false, sternPort: false, sternStbd: false },
    score: 0,
    balanceStreak: 0,
    timeElapsed: 0,
    nextSurgeTime: 4.0,
    surgeSector: -1, // 0: Left (Port) surge pushing RIGHT (+), 1: Right (Starboard) surge pushing LEFT (-)
    surgeTorque: 0,
    surgeActiveMsg: null as string | null,
    waterParticles: [] as Array<{
      x: number;
      y: number;
      vx: number;
      vy: number;
      life: number;
      maxLife: number;
      size: number;
      color: string;
    }>,
  });

  const toggleSound = () => {
    const muted = gameAudio.toggleMute();
    setIsMuted(muted);
  };

  const toggleValve = useCallback((key: ValveKey) => {
    if (!stateRef.current.isPlaying) return;
    gameAudio.playValveTurn();
    setValves((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      stateRef.current.valves = next;
      return next;
    });
  }, []);

  const toggleAllValves = useCallback(() => {
    if (!stateRef.current.isPlaying) return;
    gameAudio.playValveTurn();
    const cur = stateRef.current.valves;
    const anyOpen = cur.bowPort || cur.bowStbd || cur.sternPort || cur.sternStbd;
    const next = {
      bowPort: !anyOpen,
      bowStbd: !anyOpen,
      sternPort: !anyOpen,
      sternStbd: !anyOpen,
    };
    stateRef.current.valves = next;
    setValves(next);
  }, []);

  const startGame = () => {
    gameAudio.playStart();
    fxRef.current.reset();

    // Start with 1 left + 1 right valve already open so water immediately flows evenly!
    const initialValves = { bowPort: true, bowStbd: true, sternPort: false, sternStbd: false };
    setValves(initialValves);
    setScore(0);
    setWaterLevel(0);
    setShipAngle(0);
    setPhase(1);
    setSurgeAlert(null);
    setGameState("PLAYING");

    stateRef.current = {
      ...stateRef.current,
      isPlaying: true,
      waterLevel: 0,
      angle: 0,
      angularVelocity: 0,
      valves: initialValves,
      score: 0,
      balanceStreak: 0,
      timeElapsed: 0,
      nextSurgeTime: 4.0,
      surgeSector: -1,
      surgeTorque: 0,
      surgeActiveMsg: null,
      waterParticles: [],
    };
  };

  // Keyboard shortcuts: 1-4 valves, Space toggle all
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!stateRef.current.isPlaying) return;
      if (e.key === "1") toggleValve("bowPort");
      else if (e.key === "2") toggleValve("bowStbd");
      else if (e.key === "3") toggleValve("sternPort");
      else if (e.key === "4") toggleValve("sternStbd");
      else if (e.code === "Space") {
        e.preventDefault();
        toggleAllValves();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [toggleValve, toggleAllValves]);

  // Persistent Simulation & Render Loop (never tears down on state changes!)
  useEffect(() => {
    const canvas = canvasRef.current;
    const container = mountRef.current;
    if (!canvas || !container) return;

    let animId = 0;
    let lastTime = performance.now();
    let lastHudSync = 0;

    const resize = () => {
      const rect = container.getBoundingClientRect();
      if (rect.width < 50 || rect.height < 50) return;
      const { w, h, dpr } = setupHiDPICanvas(canvas, rect.width, rect.height, 2);
      stateRef.current.w = w;
      stateRef.current.h = h;
      stateRef.current.dpr = dpr;
    };

    const ro = new ResizeObserver(() => resize());
    ro.observe(container);
    resize();

    const render = (now: number) => {
      const rawDt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;
      const fx = fxRef.current;
      const dt = fx.step(rawDt);

      const st = stateRef.current;
      const v = st.valves;
      const { w, h, dpr } = st;

      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const dockLeft = 48;
      const dockRight = w - 48;
      const dockBottom = h - 30;
      const dockTop = 54;
      const dockDepth = dockBottom - dockTop;

      if (st.isPlaying && dt > 0) {
        st.timeElapsed += dt;

        const portOpen = (v.bowPort ? 1 : 0) + (v.sternPort ? 1 : 0);
        const stbdOpen = (v.bowStbd ? 1 : 0) + (v.sternStbd ? 1 : 0);
        const openCount = portOpen + stbdOpen;

        if (openCount > 0) {
          st.waterLevel = Math.min(100, st.waterLevel + openCount * 1.95 * dt);
        }

        // Pressurized water jet spray droplets
        const jetY = dockBottom - 20;
        if (portOpen > 0 && st.waterParticles.length < 120) {
          for (let k = 0; k < portOpen * 2; k++) {
            st.waterParticles.push({
              x: dockLeft + 18,
              y: jetY + (Math.random() - 0.5) * 10,
              vx: 105 + Math.random() * 85 * portOpen,
              vy: -35 - Math.random() * 50,
              life: 0.45 + Math.random() * 0.3,
              maxLife: 0.75,
              size: 2 + Math.random() * 2.4,
              color: Math.random() < 0.4 ? "#e0f2fe" : "#38bdf8",
            });
          }
        }
        if (stbdOpen > 0 && st.waterParticles.length < 120) {
          for (let k = 0; k < stbdOpen * 2; k++) {
            st.waterParticles.push({
              x: dockRight - 18,
              y: jetY + (Math.random() - 0.5) * 10,
              vx: -(105 + Math.random() * 85 * stbdOpen),
              vy: -35 - Math.random() * 50,
              life: 0.45 + Math.random() * 0.3,
              maxLife: 0.75,
              size: 2 + Math.random() * 2.4,
              color: Math.random() < 0.4 ? "#e0f2fe" : "#38bdf8",
            });
          }
        }

        const currentPhase: 1 | 2 | 3 =
          st.waterLevel < 38 ? 1 : st.waterLevel < 76 ? 2 : 3;

        // CORRECTED TIDAL SURGE PHYSICS:
        // Left (Port) Surge (sector 0) pushes water FROM left wall -> pushes ship RIGHT (+torque)!
        // Right (Starboard) Surge (sector 1) pushes water FROM right wall -> pushes ship LEFT (-torque)!
        // To counter a LEFT surge (+), player opens RIGHT valves [2, 4] (-) or closes LEFT valves!
        if (st.timeElapsed >= st.nextSurgeTime) {
          st.nextSurgeTime = st.timeElapsed + 4.2 + Math.random() * 2.0;
          st.surgeSector = Math.random() < 0.5 ? 0 : 1;
          st.surgeTorque = (st.surgeSector === 0 ? 1 : -1) * (2.5 + Math.random() * 1.1);
          fx.triggerShake(4, 0.2);
          gameAudio.playSplash();

          const msg =
            st.surgeSector === 0
              ? "좌현 수압 급상승 → 우현 밸브[2·4] 열어 균형 맞추기!"
              : "우현 수압 급상승 ← 좌현 밸브[1·3] 열어 균형 맞추기!";
          st.surgeActiveMsg = msg;
          setSurgeAlert(msg);
          fx.addPopup(
            st.surgeSector === 0 ? dockLeft + 88 : dockRight - 88,
            dockTop + 56,
            st.surgeSector === 0 ? "좌현 수압 서지!" : "우현 수압 서지!",
            "#fb7185",
            { scale: 1.0 }
          );
        }

        if (Math.abs(st.surgeTorque) > 0.05) {
          st.surgeTorque *= Math.pow(0.68, dt);
        } else {
          st.surgeTorque = 0;
          st.surgeSector = -1;
          if (st.surgeActiveMsg) {
            st.surgeActiveMsg = null;
            setSurgeAlert(null);
          }
        }

        // Valve Torque: Left (Port) valves push RIGHT (+), Right (Starboard) valves push LEFT (-)
        const portTorque = portOpen * 1.9;
        const stbdTorque = stbdOpen * 1.9;
        let netTorque = portTorque - stbdTorque + st.surgeTorque;

        if (currentPhase === 2) {
          netTorque += Math.sin(now * 0.0028) * 1.05;
        }

        const blockFriction = st.waterLevel < 35 ? 0.45 : 1.05;
        st.angularVelocity += netTorque * blockFriction * dt * 1.95;
        st.angularVelocity *= Math.pow(0.87, dt * 60);
        st.angle += st.angularVelocity * dt;

        // Balance score & streak
        if (openCount > 0) {
          if (Math.abs(st.angle) <= 1.0) {
            st.balanceStreak += dt;
            const mult = st.balanceStreak >= 5 ? 2 : 1;
            st.score += Math.round(dt * 240 * mult);
            if (
              Math.floor(st.balanceStreak) > Math.floor(st.balanceStreak - dt) &&
              Math.floor(st.balanceStreak) % 4 === 0
            ) {
              fx.addPopup(w / 2, dockTop + 62, `수평 유지 x${mult}`, "#34d399", { scale: 1.0 });
              gameAudio.playPerfect(2);
            }
          } else if (Math.abs(st.angle) <= 2.2) {
            st.balanceStreak = Math.max(0, st.balanceStreak - dt);
            st.score += Math.round(dt * 100);
          } else {
            st.balanceStreak = 0;
          }
        }

        // Throttled HUD Sync (~12fps)
        if (now - lastHudSync > 85) {
          lastHudSync = now;
          setWaterLevel(Math.round(st.waterLevel));
          setPhase(currentPhase);
          setShipAngle(+st.angle.toFixed(1));
          setScore(st.score);
        }

        // Failure Check (±3.8° capsize)
        if (Math.abs(st.angle) >= 3.8) {
          st.isPlaying = false;
          fx.triggerShake(12, 0.32);
          fx.triggerFlash("#ef4444", 0.35);
          gameAudio.playBomb();
          gameAudio.playFailure();
          setShipAngle(+st.angle.toFixed(1));
          setScore(st.score);
          setGameState("GAMEOVER");
          onFinish(st.score);
        }

        // Success Check (100% water level)
        if (st.waterLevel >= 100) {
          st.isPlaying = false;
          setWaterLevel(100);
          if (Math.abs(st.angle) <= 1.8) {
            gameAudio.playVictory();
            gameAudio.playShipHorn();
            const finalScore = st.score + 4000;
            setScore(finalScore);
            setGameState("SUCCESS");
            onFinish(finalScore);
            confetti({ particleCount: 95, spread: 80, origin: { y: 0.6 } });
          } else {
            gameAudio.playDrop();
            setScore(st.score);
            setGameState("GAMEOVER");
            onFinish(st.score);
          }
        }
      }

      // Update water jet particles
      for (let i = st.waterParticles.length - 1; i >= 0; i--) {
        const pt = st.waterParticles[i];
        pt.life -= rawDt;
        pt.vy += 260 * rawDt;
        pt.x += pt.vx * rawDt;
        pt.y += pt.vy * rawDt;
        if (pt.life <= 0 || pt.y > dockBottom) {
          st.waterParticles.splice(i, 1);
        }
      }

      // --- RENDERING ---
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const shake = fx.getShakeOffset();
      ctx.translate(shake.x, shake.y);

      ctx.clearRect(-10, -10, w + 20, h + 20);

      // Drydock Pit
      const pitGrad = ctx.createLinearGradient(0, dockTop, 0, dockBottom);
      pitGrad.addColorStop(0, "#0f172a");
      pitGrad.addColorStop(1, "#1e293b");
      ctx.fillStyle = pitGrad;
      ctx.fillRect(dockLeft, dockTop, dockRight - dockLeft, dockDepth);

      // Surge Direction Wall Highlight
      if (st.surgeSector === 0 || st.surgeSector === 1) {
        const sx = st.surgeSector === 0 ? dockLeft : dockRight - 90;
        const sg = ctx.createLinearGradient(
          st.surgeSector === 0 ? dockLeft : dockRight,
          0,
          st.surgeSector === 0 ? dockLeft + 90 : dockRight - 90,
          0
        );
        sg.addColorStop(0, "rgba(244, 63, 94, 0.45)");
        sg.addColorStop(1, "rgba(244, 63, 94, 0)");
        ctx.fillStyle = sg;
        ctx.fillRect(sx, dockTop, 90, dockDepth);
      }

      // Concrete Quay Walls
      ctx.fillStyle = "#334155";
      ctx.fillRect(0, 0, dockLeft, h);
      ctx.fillRect(dockRight, 0, w - dockRight, h);
      ctx.fillRect(0, dockBottom, w, h - dockBottom);

      for (let y = dockTop; y < dockBottom; y += 20) {
        ctx.fillStyle = Math.floor(y / 20) % 2 === 0 ? "#facc15" : "#0f172a";
        ctx.fillRect(dockLeft - 6, y, 6, 20);
        ctx.fillRect(dockRight, y, 6, 20);
      }

      // Keel Blocks
      const keelBlockY = dockBottom - 12;
      for (let bx = dockLeft + 30; bx < dockRight - 30; bx += 28) {
        ctx.fillStyle = "#475569";
        ctx.fillRect(bx, keelBlockY + 4, 16, 8);
        ctx.fillStyle = "#b45309";
        ctx.fillRect(bx, keelBlockY, 16, 4);
      }

      // Rising Seawater
      const currentWaterY = dockBottom - (st.waterLevel / 100) * (dockDepth * 0.78);
      if (st.waterLevel > 0) {
        const waterGrad = ctx.createLinearGradient(0, currentWaterY, 0, dockBottom);
        waterGrad.addColorStop(0, "rgba(56, 189, 248, 0.75)");
        waterGrad.addColorStop(1, "rgba(12, 74, 110, 0.95)");
        ctx.fillStyle = waterGrad;
        ctx.beginPath();
        ctx.moveTo(dockLeft, currentWaterY);
        const waveStep = (dockRight - dockLeft) / 20;
        for (let i = 0; i <= 20; i++) {
          const wx = dockLeft + i * waveStep;
          const wy = currentWaterY + Math.sin(now * 0.005 + i * 0.8) * 2.8;
          ctx.lineTo(wx, wy);
        }
        ctx.lineTo(dockRight, dockBottom);
        ctx.lineTo(dockLeft, dockBottom);
        ctx.closePath();
        ctx.fill();
      }

      // Active Sluice Water Jets
      const portActive = v.bowPort || v.sternPort;
      const stbdActive = v.bowStbd || v.sternStbd;

      if (portActive) {
        const jetW = (v.bowPort && v.sternPort ? 120 : 72) + Math.sin(now * 0.025) * 10;
        const jg = ctx.createLinearGradient(dockLeft + 12, 0, dockLeft + 12 + jetW, 0);
        jg.addColorStop(0, "rgba(224, 242, 254, 0.85)");
        jg.addColorStop(0.5, "rgba(56, 189, 248, 0.5)");
        jg.addColorStop(1, "rgba(56, 189, 248, 0)");
        ctx.fillStyle = jg;
        ctx.beginPath();
        ctx.moveTo(dockLeft + 14, dockBottom - 26);
        ctx.lineTo(dockLeft + 14 + jetW, dockBottom - 36);
        ctx.lineTo(dockLeft + 14 + jetW, dockBottom - 6);
        ctx.lineTo(dockLeft + 14, dockBottom - 14);
        ctx.closePath();
        ctx.fill();
      }

      if (stbdActive) {
        const jetW = (v.bowStbd && v.sternStbd ? 120 : 72) + Math.cos(now * 0.025) * 10;
        const jg = ctx.createLinearGradient(dockRight - 12, 0, dockRight - 12 - jetW, 0);
        jg.addColorStop(0, "rgba(224, 242, 254, 0.85)");
        jg.addColorStop(0.5, "rgba(56, 189, 248, 0.5)");
        jg.addColorStop(1, "rgba(56, 189, 248, 0)");
        ctx.fillStyle = jg;
        ctx.beginPath();
        ctx.moveTo(dockRight - 14, dockBottom - 26);
        ctx.lineTo(dockRight - 14 - jetW, dockBottom - 36);
        ctx.lineTo(dockRight - 14 - jetW, dockBottom - 6);
        ctx.lineTo(dockRight - 14, dockBottom - 14);
        ctx.closePath();
        ctx.fill();
      }

      // Water droplets
      for (const pt of st.waterParticles) {
        const a = Math.max(0, pt.life / pt.maxLife);
        ctx.fillStyle = pt.color;
        ctx.globalAlpha = a * 0.85;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Valve Ports
      ctx.fillStyle = portActive ? "#0284c7" : "#0f172a";
      ctx.beginPath();
      ctx.arc(dockLeft + 12, dockBottom - 20, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = portActive ? "#38bdf8" : "#64748b";
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = stbdActive ? "#0284c7" : "#0f172a";
      ctx.beginPath();
      ctx.arc(dockRight - 12, dockBottom - 20, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = stbdActive ? "#38bdf8" : "#64748b";
      ctx.stroke();

      // Vessel Cross-Section (safely stays below top inclinometer even at 100%)
      const midX = w / 2;
      const maxLift = Math.max(40, dockDepth * 0.42);
      const floatLift = st.waterLevel < 38 ? 0 : ((st.waterLevel - 38) / 62) * maxLift;
      const shipBaseY = keelBlockY - floatLift;

      ctx.save();
      ctx.translate(midX, shipBaseY - 40);
      ctx.rotate((st.angle * Math.PI) / 180);

      const shipW = Math.min(180, w * 0.36);
      const shipH = 74;

      ctx.fillStyle = "#991b1b";
      ctx.beginPath();
      ctx.roundRect(-shipW / 2, -shipH / 2 + 22, shipW, shipH - 22, [0, 0, 16, 16]);
      ctx.fill();
      ctx.strokeStyle = "#f87171";
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = "#0f172a";
      ctx.fillRect(-shipW / 2, -shipH / 2, shipW, 22);
      ctx.strokeStyle = "#38bdf8";
      ctx.strokeRect(-shipW / 2, -shipH / 2, shipW, 22);

      ctx.fillStyle = "#f97316";
      for (let cx = -shipW / 2 + 10; cx < shipW / 2 - 12; cx += 22) {
        ctx.fillRect(cx, -shipH / 2 - 13, 18, 13);
      }

      ctx.restore();

      // Top Inclinometer + Live Counter-Action Arrow Hint!
      const gaugeW = 160;
      const gaugeH = 22;
      const gx = midX - gaugeW / 2;
      const gy = 14;

      ctx.fillStyle = "#020617";
      ctx.beginPath();
      ctx.roundRect(gx, gy, gaugeW, gaugeH, 6);
      ctx.fill();
      ctx.strokeStyle = "#334155";
      ctx.lineWidth = 2;
      ctx.stroke();

      const safeWidth = 48;
      ctx.fillStyle = "rgba(34, 197, 94, 0.25)";
      ctx.fillRect(midX - safeWidth / 2, gy + 2, safeWidth, gaugeH - 4);
      ctx.strokeStyle = "#22c55e";
      ctx.strokeRect(midX - safeWidth / 2, gy + 2, safeWidth, gaugeH - 4);

      const bubbleX = midX + Math.max(-68, Math.min(68, st.angle * 18));
      ctx.beginPath();
      ctx.arc(bubbleX, gy + gaugeH / 2, 7, 0, Math.PI * 2);
      ctx.fillStyle =
        Math.abs(st.angle) <= 1.0 ? "#22c55e" : Math.abs(st.angle) <= 2.3 ? "#facc15" : "#f43f5e";
      ctx.fill();
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Intuitive Real-Time Directional Hint next to Inclinometer
      if (st.isPlaying && Math.abs(st.angle) > 0.85) {
        const tiltRight = st.angle > 0;
        ctx.fillStyle = Math.abs(st.angle) > 2.2 ? "#fb7185" : "#fde047";
        ctx.font = getGameCanvasFont(11, "black");
        ctx.textAlign = tiltRight ? "left" : "right";
        ctx.textBaseline = "middle";
        ctx.fillText(
          tiltRight ? "← 우현[2·4] 열기" : "좌현[1·3] 열기 →",
          tiltRight ? gx + gaugeW + 10 : gx - 10,
          gy + gaugeH / 2
        );
      }

      fx.renderWorldFX(ctx);
      fx.renderScreenFX(ctx, w, h);

      ctx.restore();
      animId = requestAnimationFrame(render);
    };

    animId = requestAnimationFrame(render);
    return () => {
      cancelAnimationFrame(animId);
      ro.disconnect();
    };
  }, [onFinish]);

  return (
    <div className="relative w-full h-full flex flex-col bg-slate-950 font-hd select-none overflow-hidden text-white rounded-xl lg:rounded-2xl">
      {/* Compact Top HUD */}
      <div className="flex items-center justify-between px-3 py-2 bg-slate-900 border-b border-slate-800 shrink-0 z-10">
        <div className="flex items-center gap-2">
          <div className="p-1.5 bg-cyan-500/20 text-cyan-400 rounded-lg border border-cyan-500/30">
            <Waves className="w-4 h-4" />
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs sm:text-sm font-black text-white">드라이도크 안전 진수식</span>
            <span className="text-[11px] font-bold text-cyan-300 border-l border-slate-700 pl-2">
              {phase}단계
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <div className="flex items-center gap-1 bg-slate-800 px-2 py-1 rounded-md border border-slate-700">
            <Gauge className="w-3.5 h-3.5 text-cyan-400" />
            <span className="font-black text-cyan-300 tabular-nums">{waterLevel}%</span>
          </div>
          <div className="flex items-center gap-1 bg-slate-800 px-2 py-1 rounded-md border border-slate-700">
            <Compass className="w-3.5 h-3.5 text-amber-400" />
            <span
              className={`font-black tabular-nums ${
                Math.abs(shipAngle) <= 1.0
                  ? "text-emerald-300"
                  : Math.abs(shipAngle) <= 2.3
                  ? "text-amber-300"
                  : "text-rose-400"
              }`}
            >
              {shipAngle > 0 ? `+${shipAngle}°` : `${shipAngle}°`}
            </span>
          </div>
          <div className="bg-cyan-950/80 px-2.5 py-1 rounded-md border border-cyan-700">
            <span className="font-black text-amber-300 tabular-nums">{score.toLocaleString()}점</span>
          </div>
          <button onClick={toggleSound} className="p-1 text-slate-400 hover:text-white cursor-pointer">
            {isMuted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4 text-emerald-400" />}
          </button>
        </div>
      </div>

      {/* Main Canvas Viewport */}
      <div ref={mountRef} className="relative flex-1 w-full min-h-0 overflow-hidden bg-slate-900">
        <canvas ref={canvasRef} className="absolute inset-0 block w-full h-full" />

        {/* Dynamic Surge Alert */}
        {surgeAlert && gameState === "PLAYING" && (
          <div className="absolute top-12 left-1/2 -translate-x-1/2 pointer-events-none z-20 animate-in fade-in zoom-in-95 duration-150">
            <div className="px-3.5 py-1 rounded-xl text-xs font-black bg-rose-950/90 border border-rose-500 text-rose-200 shadow-xl whitespace-nowrap">
              {surgeAlert}
            </div>
          </div>
        )}

        {/* Crisp 3-Step READY Overlay */}
        {gameState === "READY" && (
          <div className="absolute inset-0 bg-slate-950/85 backdrop-blur-sm flex flex-col items-center justify-center p-5 text-center z-20">
            <div className="w-12 h-12 rounded-2xl bg-cyan-500/20 border border-cyan-500/30 flex items-center justify-center mb-2.5 text-cyan-400">
              <Waves className="w-6 h-6" />
            </div>
            <h3 className="text-lg sm:text-xl font-black text-white mb-1">드라이도크 안전 진수식</h3>
            <p className="text-xs sm:text-sm text-slate-300 mb-4">
              좌·우 밸브로 수평을 유지하며 도크 해수를 100% 채워 선박을 띄우세요.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 w-full max-w-lg mb-5 text-left">
              <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-2.5">
                <div className="text-[11px] font-black text-cyan-400 mb-0.5">[1·3] 좌현 / [2·4] 우현</div>
                <div className="text-xs font-bold text-white">주수 밸브 개폐</div>
                <div className="text-[11px] text-slate-400">Space 전체 열기/닫기</div>
              </div>
              <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-2.5">
                <div className="text-[11px] font-black text-emerald-400 mb-0.5">수평 균형 원리</div>
                <div className="text-xs font-bold text-white">기울어진 쪽 밸브 열기</div>
                <div className="text-[11px] text-slate-400">우측 기울면 → 우현[2·4] 개방</div>
              </div>
              <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-2.5">
                <div className="text-[11px] font-black text-rose-400 mb-0.5">안전 한계 ±3.8°</div>
                <div className="text-xs font-bold text-white">녹색(±1°) 유지 보너스</div>
                <div className="text-[11px] text-slate-400">100% 수위 달성 시 완료</div>
              </div>
            </div>

            <button
              onClick={startGame}
              className="px-7 py-2.5 bg-cyan-600 hover:bg-cyan-500 active:scale-95 text-white font-black text-sm rounded-xl shadow-lg shadow-cyan-600/30 flex items-center gap-2 cursor-pointer"
            >
              <Play className="w-4 h-4 fill-white" />
              주수 진수 시작
            </button>
          </div>
        )}

        {/* GAMEOVER Overlay */}
        {gameState === "GAMEOVER" && (
          <div className="absolute inset-0 bg-slate-950/90 backdrop-blur-md flex flex-col items-center justify-center p-5 text-center z-20 animate-in fade-in zoom-in-95">
            <div className="w-12 h-12 rounded-2xl bg-rose-500/20 border border-rose-500/30 flex items-center justify-center mb-2 text-rose-400">
              <AlertTriangle className="w-7 h-7" />
            </div>
            <h3 className="text-lg sm:text-xl font-black text-white mb-1">선체 경사 초과 (진수 중단)</h3>
            <p className="text-xs text-slate-300 max-w-sm mb-4">
              우측(+)으로 기울면 우현 밸브[2·4]를, 좌측(-)으로 기울면 좌현 밸브[1·3]를 열어 수평을 맞추세요.
            </p>
            <div className="bg-slate-900 border border-slate-800 px-5 py-2 rounded-xl mb-4">
              <span className="text-[10px] text-slate-400 block">달성 점수</span>
              <span className="text-xl font-black text-amber-300 tabular-nums">{score.toLocaleString()}점</span>
            </div>
            <button
              onClick={startGame}
              className="px-6 py-2.5 bg-cyan-600 hover:bg-cyan-500 active:scale-95 text-white font-black text-sm rounded-xl flex items-center gap-2 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              다시 진수하기
            </button>
          </div>
        )}

        {/* SUCCESS Overlay */}
        {gameState === "SUCCESS" && (
          <div className="absolute inset-0 bg-slate-950/90 backdrop-blur-md flex flex-col items-center justify-center p-5 text-center z-20 animate-in fade-in zoom-in-95">
            <div className="w-12 h-12 rounded-2xl bg-amber-500/20 border border-amber-500/30 flex items-center justify-center mb-2 text-amber-400">
              <Sparkles className="w-7 h-7" />
            </div>
            <h3 className="text-lg sm:text-xl font-black text-white mb-1">무사고 명품 진수식 성공!</h3>
            <div className="text-2xl sm:text-3xl font-black text-amber-300 mb-4 tabular-nums">
              {score.toLocaleString()}점
            </div>
            <button
              onClick={startGame}
              className="px-6 py-2.5 bg-cyan-600 hover:bg-cyan-500 active:scale-95 text-white font-black text-sm rounded-xl flex items-center gap-2 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              다시 진수하기
            </button>
          </div>
        )}
      </div>

      {/* Bottom 4 Valve Controls */}
      <div className="px-3 py-2 bg-slate-900 border-t border-slate-800 shrink-0 z-10 grid grid-cols-2 sm:grid-cols-4 gap-2">
        {(
          [
            { key: "bowPort" as ValveKey, label: "[1] 좌현 주수 A", sub: "배를 우측(→)으로 밀기" },
            { key: "bowStbd" as ValveKey, label: "[2] 우현 주수 A", sub: "배를 좌측(←)으로 밀기" },
            { key: "sternPort" as ValveKey, label: "[3] 좌현 주수 B", sub: "배를 우측(→)으로 밀기" },
            { key: "sternStbd" as ValveKey, label: "[4] 우현 주수 B", sub: "배를 좌측(←)으로 밀기" },
          ] as const
        ).map((item) => {
          const isOpen = valves[item.key];
          return (
            <button
              key={item.key}
              onClick={() => toggleValve(item.key)}
              disabled={gameState !== "PLAYING"}
              className={`p-2 rounded-lg border flex flex-col items-center justify-center transition-all cursor-pointer active:scale-95 disabled:opacity-50 ${
                isOpen
                  ? "bg-cyan-500/25 border-cyan-400 text-cyan-200 font-bold"
                  : "bg-slate-800 border-slate-700 text-slate-400 hover:text-white"
              }`}
            >
              <span className="text-xs font-black">{item.label}</span>
              <span className="text-[10px] opacity-80 mt-0.5">
                {isOpen ? `열림 · ${item.sub}` : "닫힘 (클릭)"}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
