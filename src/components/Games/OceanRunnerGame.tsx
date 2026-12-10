import React, { useEffect, useRef, useState, useCallback } from "react";
import { GameIntroBackdrop, GameIntroBanner } from "./GameIntroVisuals";
import {
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
  Compass,
  Zap,
  Gauge,
  ArrowLeft,
  ArrowRight,
  Award,
  ShieldAlert,
} from "lucide-react";
import confetti from "canvas-confetti";
import { gameAudio } from "../../lib/gameSounds";
import { getGameCanvasFont } from "../../lib/gameFonts";
import { CanvasFXManager, setupHiDPICanvas } from "../../lib/gameEffects";
import {
  drawAtmosphericOverlay,
  drawDetailedShipTopDown,
  drawOceanSurface,
} from "../../lib/gameGraphics";

interface OceanRunnerGameProps {
  onFinish: (score: number) => void;
}

interface Obstacle {
  id: number;
  x: number;
  y: number;
  width: number;
  height: number;
  type: "reef" | "container" | "gate" | "fuel";
  color?: string;
  passed: boolean;
  nearMissed?: boolean;
  collected?: boolean;
  bobPhase: number;
}

interface WakeParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  alpha: number;
}

const CONTAINER_COLORS = ["#dc2626", "#ea580c", "#0284c7", "#7c3aed"];

export default function OceanRunnerGame({ onFinish }: OceanRunnerGameProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fxRef = useRef(new CanvasFXManager());

  const [gameState, setGameState] = useState<"READY" | "PLAYING" | "GAMEOVER">("READY");
  const [score, setScore] = useState(0);
  const [speedKnots, setSpeedKnots] = useState(18);
  const [distanceMeters, setDistanceMeters] = useState(0);
  const [shipHullLife, setShipHullLife] = useState(3);
  const [turboCharge, setTurboCharge] = useState(50); // 0 to 100
  const [combo, setCombo] = useState(0);
  const [seaStageName, setSeaStageName] = useState("영암만 출항 수로");
  const [isMuted, setIsMuted] = useState(gameAudio.getMuted());

  const keysRef = useRef<{ left: boolean; right: boolean; boost: boolean }>({
    left: false,
    right: false,
    boost: false,
  });

  const stateRef = useRef({
    isPlaying: false,
    score: 0,
    distance: 0,
    speed: 18,
    shipX: 400,
    shipY: 420,
    shipAngle: 0,
    shipVx: 0,
    pointerTargetX: null as number | null,
    obstacles: [] as Obstacle[],
    nextObstacleY: -100,
    wakeParticles: [] as WakeParticle[],
    hullLife: 3,
    invulnTimer: 0,
    turboCharge: 55, // 0..100 energy
    isBoosting: false,
    combo: 0,
    maxCombo: 0,
    nearMissCount: 0,
    screenW: 800,
    screenH: 520,
    dpr: 1,
    waterOffset: 0,
    lastHudSync: 0,
    lastTime: performance.now(),
  });

  const toggleSound = (e: React.MouseEvent) => {
    e.stopPropagation();
    setIsMuted(gameAudio.toggleMute());
  };

  const startGame = useCallback(() => {
    const s = stateRef.current;
    fxRef.current.reset();

    s.isPlaying = true;
    s.score = 0;
    s.distance = 0;
    s.speed = 18;
    s.shipX = s.screenW / 2;
    s.shipY = s.screenH - 96;
    s.shipAngle = 0;
    s.shipVx = 0;
    s.pointerTargetX = null;
    s.obstacles = [];
    s.nextObstacleY = -120;
    s.wakeParticles = [];
    s.hullLife = 3;
    s.invulnTimer = 0;
    s.turboCharge = 55;
    s.isBoosting = false;
    s.combo = 0;
    s.maxCombo = 0;
    s.nearMissCount = 0;
    s.lastTime = performance.now();
    s.lastHudSync = 0;

    setGameState("PLAYING");
    setScore(0);
    setDistanceMeters(0);
    setSpeedKnots(18);
    setShipHullLife(3);
    setTurboCharge(55);
    setCombo(0);
    setSeaStageName("영암만 출항 수로");

    gameAudio.playStart();
  }, []);

  const handleGameOver = useCallback(() => {
    const s = stateRef.current;
    if (!s.isPlaying) return;
    s.isPlaying = false;
    const finalScore = Math.floor(s.score);

    setGameState("GAMEOVER");
    setScore(finalScore);
    setDistanceMeters(Math.floor(s.distance));
    setShipHullLife(0);

    if (finalScore >= 2000) {
      gameAudio.playVictory();
      confetti({ particleCount: 80, spread: 68, origin: { y: 0.6 } });
    } else {
      gameAudio.playFailure();
    }

    onFinish(finalScore);
  }, [onFinish]);

  // Keyboard controls
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (["ArrowLeft", "ArrowRight", "ArrowUp", " "].includes(e.key)) {
        if (stateRef.current.isPlaying) e.preventDefault();
      }
      if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") keysRef.current.left = true;
      if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") keysRef.current.right = true;
      if (e.key === " " || e.key === "ArrowUp" || e.key === "w" || e.key === "W") {
        keysRef.current.boost = true;
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") keysRef.current.left = false;
      if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") keysRef.current.right = false;
      if (e.key === " " || e.key === "ArrowUp" || e.key === "w" || e.key === "W") {
        keysRef.current.boost = false;
      }
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, []);

  // Direct pointer/touch steering on canvas
  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!stateRef.current.isPlaying || e.buttons === 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    stateRef.current.pointerTargetX = e.clientX - rect.left;
  };
  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!stateRef.current.isPlaying) return;
    const rect = e.currentTarget.getBoundingClientRect();
    stateRef.current.pointerTargetX = e.clientX - rect.left;
  };
  const handleCanvasPointerUp = () => {
    stateRef.current.pointerTargetX = null;
  };

  // Main 2D Canvas Loop
  useEffect(() => {
    const canvas = canvasRef.current;
    const container = mountRef.current;
    if (!canvas || !container) return;

    let animId = 0;

    const resize = () => {
      const rect = container.getBoundingClientRect();
      if (rect.width < 50 || rect.height < 50) return;
      const { w, h, dpr } = setupHiDPICanvas(canvas, rect.width, rect.height);
      stateRef.current.screenW = w;
      stateRef.current.screenH = h;
      stateRef.current.dpr = dpr;
      if (!stateRef.current.isPlaying) {
        stateRef.current.shipX = w / 2;
        stateRef.current.shipY = h - 96;
      }
    };

    const ro = new ResizeObserver(resize);
    ro.observe(container);
    resize();

    const spawnObstacle = () => {
      const s = stateRef.current;
      const w = s.screenW;
      const roll = Math.random();
      let type: "reef" | "container" | "gate" | "fuel" = "container";
      if (roll < 0.36) type = "container";
      else if (roll < 0.64) type = "reef";
      else if (roll < 0.86) type = "gate";
      else type = "fuel";

      const margin = 76;
      const x = margin + Math.random() * Math.max(80, w - margin * 2);

      s.obstacles.push({
        id: Math.random(),
        x,
        y: -70,
        width: type === "gate" ? 136 : type === "fuel" ? 34 : type === "container" ? 54 : 52,
        height: type === "gate" ? 22 : type === "fuel" ? 34 : type === "container" ? 28 : 44,
        type,
        color: type === "container" ? CONTAINER_COLORS[Math.floor(Math.random() * CONTAINER_COLORS.length)] : undefined,
        passed: false,
        nearMissed: false,
        collected: false,
        bobPhase: Math.random() * Math.PI * 2,
      });

      const gap = Math.max(125, 225 - s.speed * 3.1);
      s.nextObstacleY = -gap;
    };

    const render = (time: number) => {
      const rawDt = Math.min((time - stateRef.current.lastTime) / 1000, 0.06);
      stateRef.current.lastTime = time;

      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const s = stateRef.current;
      const fx = fxRef.current;
      const dt = fx.step(rawDt);

      const w = s.screenW;
      const h = s.screenH;
      const dpr = s.dpr;

      // Determine Sea Trial phase from distance
      const phase = s.distance < 900 ? 0 : s.distance < 2100 ? 1 : 2; // 0: Bay, 1: Open Sea, 2: Night Radar

      if (s.isPlaying && dt > 0) {
        if (s.invulnTimer > 0) s.invulnTimer = Math.max(0, s.invulnTimer - dt);

        // Eco-Turbo boost energy logic
        if (keysRef.current.boost && s.turboCharge > 1) {
          if (!s.isBoosting) {
            gameAudio.playPowerup();
          }
          s.isBoosting = true;
          s.turboCharge = Math.max(0, s.turboCharge - dt * 26);
        } else {
          s.isBoosting = false;
          s.turboCharge = Math.min(100, s.turboCharge + dt * 5.5);
        }

        const baseCruise = 17 + Math.min(13, s.distance / 320);
        const targetSpeed = baseCruise + (s.isBoosting ? 13 : 0);
        s.speed += (targetSpeed - s.speed) * Math.min(1, dt * 4.5);
        const currentSpeed = s.speed;

        // Smooth agile steering (Keyboard + Drag)
        const maxSteerVel = 280 + currentSpeed * 5;
        let desiredVx = 0;
        if (keysRef.current.left) desiredVx = -maxSteerVel;
        else if (keysRef.current.right) desiredVx = maxSteerVel;
        else if (s.pointerTargetX !== null) {
          const diff = s.pointerTargetX - s.shipX;
          desiredVx = Math.max(-maxSteerVel, Math.min(maxSteerVel, diff * 7.5));
        }

        s.shipVx += (desiredVx - s.shipVx) * Math.min(1, dt * 13);
        s.shipX += s.shipVx * dt;
        s.shipX = Math.max(44, Math.min(w - 44, s.shipX));
        s.shipY = h - 96;

        const targetAngle = (s.shipVx / maxSteerVel) * 0.24;
        s.shipAngle += (targetAngle - s.shipAngle) * Math.min(1, dt * 11);

        // Forward scroll
        const scrollDist = currentSpeed * 18.5 * dt;
        s.waterOffset = (s.waterOffset + scrollDist) % 72;
        s.distance += scrollDist * 0.38;

        // Twin-screw & Kelvin V-wake foam emission (capped for 60fps performance)
        if (s.wakeParticles.length < 95) {
          const sternY = s.shipY + 34;
          s.wakeParticles.push(
            {
              x: s.shipX - 7 + (Math.random() - 0.5) * 4,
              y: sternY,
              vx: -28 - Math.random() * 20,
              vy: scrollDist * 0.48,
              radius: 2.5 + Math.random() * 2.5,
              alpha: s.isBoosting ? 0.9 : 0.65,
            },
            {
              x: s.shipX + 7 + (Math.random() - 0.5) * 4,
              y: sternY,
              vx: 28 + Math.random() * 20,
              vy: scrollDist * 0.48,
              radius: 2.5 + Math.random() * 2.5,
              alpha: s.isBoosting ? 0.9 : 0.65,
            }
          );
        }

        // Spawn obstacles
        s.nextObstacleY += scrollDist;
        if (s.nextObstacleY >= 0) {
          spawnObstacle();
        }

        // Collision & Near-Miss detection
        const shipHalfW = 16;
        const shipHalfH = 32;
        const activeObstacles: Obstacle[] = [];

        for (const obs of s.obstacles) {
          obs.y += scrollDist;

          // 1. Speed Radar Gate
          if (obs.type === "gate" && !obs.passed && obs.y > s.shipY - 12) {
            obs.passed = true;
            const distToCenter = Math.abs(s.shipX - obs.x);
            if (distToCenter < obs.width / 2) {
              s.combo += 1;
              s.maxCombo = Math.max(s.maxCombo, s.combo);
              const mult = Math.min(5, 1 + Math.floor(s.combo / 2));
              const pts = 260 * mult;
              s.score += pts;
              s.turboCharge = Math.min(100, s.turboCharge + 18);
              gameAudio.playCombo(Math.min(8, s.combo));
              fx.addRing(obs.x, obs.y, 75, "#4ade80", { lineWidth: 3 });
              fx.addPopup(s.shipX, s.shipY - 46, `GATE x${mult} +${pts}`, "#4ade80", {
                subtext: `${s.combo}연속 게이트 돌파`,
              });
            } else {
              s.combo = 0;
            }
          }

          // 2. Eco-Fuel Cell
          if (obs.type === "fuel" && !obs.collected) {
            const dist = Math.hypot(s.shipX - obs.x, s.shipY - obs.y);
            if (dist < 44) {
              obs.collected = true;
              s.score += 220;
              s.turboCharge = Math.min(100, s.turboCharge + 42);
              gameAudio.playPickup();
              fx.addRing(obs.x, obs.y, 50, "#38bdf8", { lineWidth: 2.5 });
              fx.burstSparks(obs.x, obs.y, 14, ["#34d399", "#38bdf8", "#ffffff"], { gravity: 0, speedMax: 160 });
              fx.addPopup(obs.x, obs.y - 20, "ECO FUEL +42%", "#34d399", { scale: 0.95 });
            }
          }

          // 3. Hazards (Floating Container / Reef)
          if ((obs.type === "container" || obs.type === "reef") && !obs.passed) {
            const dx = Math.abs(s.shipX - obs.x);
            const dy = Math.abs(s.shipY - obs.y);
            const hitW = shipHalfW + obs.width / 2 - 4;
            const hitH = shipHalfH + obs.height / 2 - 4;

            if (dx < hitW && dy < hitH) {
              obs.passed = true;

              // Eco-Turbo Shield smashes floating containers!
              if (s.isBoosting && obs.type === "container") {
                obs.collected = true;
                s.score += 320;
                gameAudio.playSlice();
                fx.triggerShake(6, 0.16);
                fx.burstSparks(obs.x, obs.y, 24, [obs.color || "#f97316", "#fde047", "#ffffff"], {
                  gravity: 80,
                  speedMax: 260,
                });
                fx.addPopup(obs.x, obs.y - 16, "TURBO SMASH +320!", "#38bdf8", { scale: 1.08 });
              } else if (s.invulnTimer <= 0) {
                s.hullLife -= 1;
                s.invulnTimer = 1.35;
                s.speed = Math.max(11, s.speed - 9);
                s.combo = 0;
                gameAudio.playBomb();
                fx.triggerShake(11, 0.3);
                fx.triggerFlash("#ef4444", 0.32);
                fx.triggerHitStop(0.05);
                fx.burstSparks(obs.x, obs.y, 22, ["#f87171", "#fbbf24", "#ffffff"], { gravity: 40, speedMax: 240 });
                fx.addPopup(s.shipX, s.shipY - 40, "선체 충돌!", "#f87171", { subtext: `내구도 ${s.hullLife}/3` });

                if (s.hullLife <= 0) {
                  handleGameOver();
                  break;
                }
              }
            } else if (!obs.nearMissed && obs.y > s.shipY + 10 && dy < hitH + 34 && dx < hitW + 28) {
              // NEAR MISS bonus!
              obs.nearMissed = true;
              s.nearMissCount += 1;
              s.score += 180;
              s.turboCharge = Math.min(100, s.turboCharge + 22);
              gameAudio.playNearMiss();
              fx.addPopup(s.shipX, s.shipY - 36, "NEAR MISS +180!", "#22d3ee", {
                subtext: "터보 +22%",
                scale: 0.96,
              });
            }
          }

          if (obs.y < h + 110 && !obs.collected) {
            activeObstacles.push(obs);
          }
        }
        s.obstacles = activeObstacles;

        // Continuous distance scoring
        const scoreMult = 1 + Math.min(4, Math.floor(s.combo / 2)) * 0.25;
        s.score += dt * currentSpeed * 1.9 * scoreMult;

        // Throttled React HUD sync (~12fps instead of 60fps!)
        if (time - s.lastHudSync > 85) {
          s.lastHudSync = time;
          setScore(Math.floor(s.score));
          setDistanceMeters(Math.floor(s.distance));
          setSpeedKnots(Math.floor(currentSpeed));
          setShipHullLife(s.hullLife);
          setTurboCharge(Math.round(s.turboCharge));
          setCombo(s.combo);
          setSeaStageName(phase === 0 ? "영암만 출항 수로" : phase === 1 ? "외해 고속 시운전" : "야간 레이더 항해");
        }
      }

      // ---------------- RENDERING ----------------
      ctx.save();
      ctx.scale(dpr, dpr);
      const shake = fx.getShakeOffset();
      ctx.translate(shake.x, shake.y);

      // 1. Dynamic Layered Maritime Ocean with Caustics & Rolling Swells
      drawOceanSurface(ctx, w, h, time * 0.001, {
        scrollY: s.waterOffset + s.distance * 8,
        style: phase === 2 ? "harbor" : "deep",
        waveAmp: phase === 1 ? 1.25 : 0.95,
      });
      if (phase === 2) {
        ctx.fillStyle = "rgba(2, 6, 23, 0.42)";
        ctx.fillRect(-16, -16, w + 32, h + 32);
      } else if (phase === 0) {
        // Subtle sunlit coastal water sheen in Yeongam Bay
        const sunGlint = ctx.createLinearGradient(0, 0, w, h);
        sunGlint.addColorStop(0, "rgba(56, 189, 248, 0.14)");
        sunGlint.addColorStop(1, "rgba(14, 116, 144, 0.04)");
        ctx.fillStyle = sunGlint;
        ctx.fillRect(0, 0, w, h);
      }

      // Turbo Speed Lines at viewport edges
      if (s.isBoosting && s.isPlaying) {
        ctx.save();
        ctx.strokeStyle = "rgba(56, 189, 248, 0.35)";
        ctx.lineWidth = 2;
        for (let i = 0; i < 10; i++) {
          const lx = i % 2 === 0 ? 12 + (i * 19) % 70 : w - 12 - ((i * 23) % 70);
          const ly = ((time * 0.9 + i * 97) % (h + 120)) - 60;
          ctx.beginPath();
          ctx.moveTo(lx, ly);
          ctx.lineTo(lx, ly + 48);
          ctx.stroke();
        }
        ctx.restore();
      }

      // 2. Wake Foam Particles
      for (let i = s.wakeParticles.length - 1; i >= 0; i--) {
        const p = s.wakeParticles[i];
        p.y += p.vy * rawDt * 18;
        p.x += p.vx * rawDt;
        p.radius += rawDt * 10;
        p.alpha -= rawDt * 1.35;
        if (p.alpha <= 0) {
          s.wakeParticles.splice(i, 1);
          continue;
        }
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
        ctx.fillStyle = s.isBoosting
          ? `rgba(125, 211, 252, ${p.alpha * 0.72})`
          : `rgba(224, 242, 254, ${p.alpha * 0.58})`;
        ctx.fill();
      }

      // 3. Render Obstacles & Targets
      for (const obs of s.obstacles) {
        ctx.save();
        const bob = Math.sin(time * 0.004 + obs.bobPhase) * 2.5;
        ctx.translate(obs.x, obs.y + bob);

        if (obs.type === "container") {
          const cw = obs.width;
          const ch = obs.height;
          // Animated water ripple & contact shadow under floating container
          const rip = 4 + Math.sin(time * 0.006 + obs.bobPhase) * 2.5;
          ctx.strokeStyle = "rgba(224, 242, 254, 0.34)";
          ctx.lineWidth = 1.5;
          ctx.strokeRect(-cw / 2 - rip, -ch / 2 - rip, cw + rip * 2, ch + rip * 2);
          ctx.fillStyle = "rgba(2, 6, 23, 0.48)";
          ctx.fillRect(-cw / 2 + 4, -ch / 2 + 5, cw, ch);

          // 3D Shaded 40ft Corrugated ISO Container
          const cGrad = ctx.createLinearGradient(-cw / 2, -ch / 2, cw / 2, ch / 2);
          cGrad.addColorStop(0, obs.color || "#dc2626");
          cGrad.addColorStop(0.65, obs.color || "#b91c1c");
          cGrad.addColorStop(1, "#0f172a");
          ctx.fillStyle = cGrad;
          ctx.fillRect(-cw / 2, -ch / 2, cw, ch);

          // Metallic corrugation ribs (light + shadow pair)
          for (let cx = -cw / 2 + 6; cx < cw / 2 - 3; cx += 6) {
            ctx.fillStyle = "rgba(255, 255, 255, 0.22)";
            ctx.fillRect(cx, -ch / 2 + 2, 1.5, ch - 4);
            ctx.fillStyle = "rgba(2, 6, 23, 0.32)";
            ctx.fillRect(cx + 1.5, -ch / 2 + 2, 1.5, ch - 4);
          }

          // Top specular edge & corner steel castings
          ctx.fillStyle = "rgba(255, 255, 255, 0.3)";
          ctx.fillRect(-cw / 2, -ch / 2, cw, 2);
          ctx.fillStyle = "#cbd5e1";
          const corners = [
            [-cw / 2, -ch / 2],
            [cw / 2 - 4, -ch / 2],
            [-cw / 2, ch / 2 - 4],
            [cw / 2 - 4, ch / 2 - 4],
          ];
          for (const [kx, ky] of corners) ctx.fillRect(kx, ky, 4, 4);

          ctx.strokeStyle = "rgba(15, 23, 42, 0.8)";
          ctx.lineWidth = 1.6;
          ctx.strokeRect(-cw / 2, -ch / 2, cw, ch);

          // Stenciled yellow hazard badge
          ctx.fillStyle = "#facc15";
          ctx.fillRect(-12, -5.5, 24, 11);
          ctx.fillStyle = "#0f172a";
          ctx.font = getGameCanvasFont(7, "black");
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText("40FT", 0, 0.5);
        } else if (obs.type === "reef") {
          // Shallow turquoise shoal halo & breaking surf ring
          const foamR = obs.width * 0.64 + Math.sin(time * 0.006 + obs.bobPhase) * 3;
          const shoal = ctx.createRadialGradient(0, 0, obs.width * 0.2, 0, 0, foamR + 8);
          shoal.addColorStop(0, "rgba(20, 184, 166, 0.36)");
          shoal.addColorStop(0.65, "rgba(125, 211, 252, 0.2)");
          shoal.addColorStop(1, "rgba(14, 116, 144, 0)");
          ctx.fillStyle = shoal;
          ctx.beginPath();
          ctx.arc(0, 0, foamR + 8, 0, Math.PI * 2);
          ctx.fill();

          ctx.strokeStyle = "rgba(224, 242, 254, 0.62)";
          ctx.lineWidth = 2.2;
          ctx.setLineDash([8, 4]);
          ctx.beginPath();
          ctx.arc(0, 0, foamR, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);

          // Multi-faceted wet basalt sea-stack rock
          const rockGrad = ctx.createLinearGradient(-obs.width / 2, -obs.height / 2, obs.width / 2, obs.height / 2);
          rockGrad.addColorStop(0, "#64748b");
          rockGrad.addColorStop(0.45, "#334155");
          rockGrad.addColorStop(1, "#0f172a");
          ctx.fillStyle = rockGrad;
          ctx.beginPath();
          ctx.moveTo(-obs.width / 2, 4);
          ctx.lineTo(-obs.width / 3, -obs.height / 2);
          ctx.lineTo(obs.width / 5, -obs.height / 2 + 4);
          ctx.lineTo(obs.width / 2, -2);
          ctx.lineTo(obs.width / 3, obs.height / 2);
          ctx.lineTo(-obs.width / 3, obs.height / 2 - 2);
          ctx.closePath();
          ctx.fill();

          // Sunlit upper ridge facet
          ctx.fillStyle = "rgba(203, 213, 225, 0.32)";
          ctx.beginPath();
          ctx.moveTo(-obs.width / 3, -obs.height / 2);
          ctx.lineTo(obs.width / 5, -obs.height / 2 + 4);
          ctx.lineTo(2, 1);
          ctx.lineTo(-obs.width / 3, 4);
          ctx.closePath();
          ctx.fill();

          ctx.strokeStyle = "rgba(226, 232, 240, 0.45)";
          ctx.lineWidth = 1.4;
          ctx.stroke();
        } else if (obs.type === "gate") {
          const halfSpan = obs.width / 2;
          // Additive Laser Radar Corridor Beam
          ctx.save();
          if (!obs.passed) {
            ctx.globalCompositeOperation = "lighter";
            ctx.strokeStyle = "rgba(52, 211, 153, 0.35)";
            ctx.lineWidth = 10;
            ctx.beginPath();
            ctx.moveTo(-halfSpan, 0);
            ctx.lineTo(halfSpan, 0);
            ctx.stroke();
          }
          ctx.strokeStyle = obs.passed ? "rgba(74, 222, 128, 0.2)" : "rgba(134, 239, 172, 0.95)";
          ctx.lineWidth = obs.passed ? 2 : 3;
          ctx.setLineDash([8, 5]);
          ctx.beginPath();
          ctx.moveTo(-halfSpan, 0);
          ctx.lineTo(halfSpan, 0);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.restore();

          // Detailed Maritime Channel Buoy Towers (Port & Starboard)
          const blink = Math.sin(time * 0.012) > 0;
          [-halfSpan, halfSpan].forEach((bx) => {
            // Water ring
            ctx.strokeStyle = "rgba(224, 242, 254, 0.32)";
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.arc(bx, 0, 15, 0, Math.PI * 2);
            ctx.stroke();
            // Metallic buoy collar
            const bGrad = ctx.createRadialGradient(bx - 3, -3, 2, bx, 0, 12);
            bGrad.addColorStop(0, "#10b981");
            bGrad.addColorStop(1, "#064e3b");
            ctx.fillStyle = bGrad;
            ctx.beginPath();
            ctx.arc(bx, 0, 11.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = "#d1fae5";
            ctx.lineWidth = 1.4;
            ctx.stroke();
            // Blinking beacon lens
            ctx.fillStyle = blink && !obs.passed ? "#ffffff" : "#4ade80";
            ctx.beginPath();
            ctx.arc(bx, 0, 5.2, 0, Math.PI * 2);
            ctx.fill();
          });

          if (!obs.passed) {
            ctx.fillStyle = "#dcfce7";
            ctx.font = getGameCanvasFont(10, "bold", true);
            ctx.textAlign = "center";
            ctx.fillText("SPEED GATE", 0, -13);
          }
        } else if (obs.type === "fuel") {
          // Metallic Cryogenic Eco-Fuel Pod with Additive Glow
          const pulse = 1 + Math.sin(time * 0.008) * 0.14;
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          const halo = ctx.createRadialGradient(0, 0, 4, 0, 0, 26 * pulse);
          halo.addColorStop(0, "rgba(52, 211, 153, 0.85)");
          halo.addColorStop(0.5, "rgba(16, 185, 129, 0.3)");
          halo.addColorStop(1, "rgba(16, 185, 129, 0)");
          ctx.fillStyle = halo;
          ctx.beginPath();
          ctx.arc(0, 0, 26 * pulse, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();

          const podGrad = ctx.createRadialGradient(-4, -4, 2, 0, 0, 14);
          podGrad.addColorStop(0, "#a7f3d0");
          podGrad.addColorStop(0.5, "#10b981");
          podGrad.addColorStop(1, "#064e3b");
          ctx.fillStyle = podGrad;
          ctx.beginPath();
          ctx.arc(0, 0, 13.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = "#ecfdf5";
          ctx.lineWidth = 1.8;
          ctx.stroke();

          // Bolt glyph
          ctx.fillStyle = "#ffffff";
          ctx.beginPath();
          ctx.moveTo(-1, -7);
          ctx.lineTo(5, -1);
          ctx.lineTo(0, 0);
          ctx.lineTo(2, 7);
          ctx.lineTo(-5, 1);
          ctx.lineTo(0, 0);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      }

      // 4. Night Phase Volumetric Bow Searchlight Cone
      if (phase === 2) {
        ctx.save();
        ctx.translate(s.shipX, s.shipY);
        ctx.rotate(s.shipAngle);
        const beam = ctx.createLinearGradient(0, -34, 0, -310);
        beam.addColorStop(0, "rgba(186, 230, 253, 0.34)");
        beam.addColorStop(1, "rgba(186, 230, 253, 0)");
        ctx.fillStyle = beam;
        ctx.beginPath();
        ctx.moveTo(-8, -32);
        ctx.lineTo(-95, -310);
        ctx.lineTo(95, -310);
        ctx.lineTo(8, -32);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      // 5. Render High-Detail HD Hyundai Samho Eco-LNG Carrier
      const blinkShip = s.invulnTimer > 0 && Math.floor(time / 80) % 2 === 0;
      if (!blinkShip) {
        ctx.save();
        ctx.translate(s.shipX, s.shipY);
        ctx.rotate(s.shipAngle);

        drawDetailedShipTopDown(ctx, {
          length: 84,
          beam: 36,
          type: "lng",
          hullColor: "#0c1f3a",
          deckColor: "#0e3a5d",
          time: time * 0.001,
          speedRatio: Math.min(1, s.speed / 28),
          shieldGlow: s.isBoosting,
        });

        // Turbo Bow Hydro-Shield Arc
        if (s.isBoosting) {
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          ctx.strokeStyle = "rgba(56, 189, 248, 0.9)";
          ctx.lineWidth = 3.5;
          ctx.beginPath();
          ctx.arc(0, -12, 37, Math.PI * 1.15, Math.PI * 1.85);
          ctx.stroke();
          ctx.strokeStyle = "rgba(186, 230, 253, 0.45)";
          ctx.lineWidth = 8;
          ctx.stroke();
          ctx.restore();
        }

        ctx.restore();
      }

      // Subtle maritime edge vignette
      drawAtmosphericOverlay(ctx, w, h, { vignette: phase === 2 ? 0.36 : 0.22 });

      // World & Screen FX
      fx.renderWorldFX(ctx);
      fx.renderScreenFX(ctx, w, h);

      ctx.restore(); // end DPR + shake
      animId = requestAnimationFrame(render);
    };

    animId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(animId);
      ro.disconnect();
    };
  }, [handleGameOver]);

  return (
    <div className="relative w-full h-full flex flex-col bg-slate-950 font-hd select-none overflow-hidden text-white rounded-xl lg:rounded-2xl">
      {/* Compact Header HUD */}
      <div className="flex items-center justify-between px-3 py-2 bg-slate-900/95 border-b border-slate-800 shrink-0 z-10 gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Compass className="w-4 h-4 text-sky-400 shrink-0" />
          <div className="flex items-center gap-2 text-xs truncate">
            <span className="font-black text-slate-100 whitespace-nowrap">영암만 Sea Trial</span>
            <span className="text-slate-600" aria-hidden="true">·</span>
            <span className="text-sky-300 font-bold whitespace-nowrap">{seaStageName}</span>
            {combo >= 2 && (
              <>
                <span className="text-slate-600 hidden sm:inline" aria-hidden="true">·</span>
                <span className="hidden sm:inline text-emerald-400 font-black whitespace-nowrap">
                  {combo} COMBO
                </span>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-3 text-xs shrink-0">
          <div className="flex items-center gap-1 text-cyan-300 font-black tabular-nums">
            <Gauge className="w-3.5 h-3.5 text-cyan-400" />
            <span>{speedKnots} KTS</span>
          </div>

          <span className="hidden sm:inline text-slate-400 font-bold tabular-nums">
            {distanceMeters.toLocaleString()}m
          </span>

          <div className="flex items-center gap-1" title="선체 내구도">
            <ShieldAlert className="w-3.5 h-3.5 text-rose-400" />
            <div className="flex gap-1">
              {[1, 2, 3].map((hp) => (
                <div
                  key={hp}
                  className={`w-2.5 h-3 rounded-xs transition-colors ${
                    hp <= shipHullLife ? "bg-rose-500" : "bg-slate-700"
                  }`}
                />
              ))}
            </div>
          </div>

          <div className="flex items-center gap-1 bg-slate-800/90 px-2.5 py-1 rounded-lg border border-slate-700">
            <Award className="w-3.5 h-3.5 text-amber-400" />
            <span className="font-black text-amber-300 tabular-nums">{score.toLocaleString()}점</span>
          </div>

          <button
            onClick={toggleSound}
            className="p-1.5 text-slate-400 hover:text-white transition-colors cursor-pointer"
            title={isMuted ? "소리 켜기" : "음소거"}
          >
            {isMuted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4 text-emerald-400" />}
          </button>
        </div>
      </div>

      {/* Main Canvas Viewport */}
      <div ref={mountRef} className="relative flex-1 w-full min-h-0 overflow-hidden bg-slate-900">
        <canvas
          ref={canvasRef}
          onPointerDown={handleCanvasPointerDown}
          onPointerMove={handleCanvasPointerMove}
          onPointerUp={handleCanvasPointerUp}
          onPointerLeave={handleCanvasPointerUp}
          className="absolute inset-0 block w-full h-full touch-none cursor-ew-resize"
        />

        {/* READY Overlay */}
        {gameState === "READY" && (
          <div className="absolute inset-0 bg-slate-950/90 backdrop-blur-sm flex flex-col items-center justify-center p-4 sm:p-5 text-center z-20 overflow-y-auto">
            <GameIntroBackdrop gameId="voyager" />

            <div className="relative z-10 flex flex-col items-center w-full max-w-[500px]">
              <GameIntroBanner
                gameId="voyager"
                title="실해역 시운전 항해"
                subtitle="장애물을 피해 녹색 레이더 게이트를 통과하며 최대한 멀리 항해하세요."
                icon={<Compass className="w-3.5 h-3.5" />}
              />

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 w-full mb-4 text-left">
                <div className="bg-slate-900/85 backdrop-blur-md border border-white/10 rounded-xl p-2.5 shadow-lg">
                  <div className="text-[11px] font-black text-sky-400 mb-0.5">←/→ · A/D · 드래그</div>
                  <div className="text-xs font-bold text-white">좌우 조타</div>
                  <div className="text-[11px] text-slate-300 mt-0.5">암초·컨테이너 회피</div>
                </div>
                <div className="bg-slate-900/85 backdrop-blur-md border border-white/10 rounded-xl p-2.5 shadow-lg">
                  <div className="text-[11px] font-black text-amber-400 mb-0.5">아슬아슬 통과</div>
                  <div className="text-xs font-bold text-white">니어미스 보너스</div>
                  <div className="text-[11px] text-slate-300 mt-0.5">가깝게 스치면 가점+충전</div>
                </div>
                <div className="bg-slate-900/85 backdrop-blur-md border border-white/10 rounded-xl p-2.5 shadow-lg">
                  <div className="text-[11px] font-black text-cyan-400 mb-0.5">Spacebar</div>
                  <div className="text-xs font-bold text-white">에코 터보 실드</div>
                  <div className="text-[11px] text-slate-300 mt-0.5">컨테이너 정면 격파 가능</div>
                </div>
              </div>

              <button
                onClick={startGame}
                className="px-7 py-2.5 bg-sky-600 hover:bg-sky-500 active:scale-95 text-white font-black text-sm rounded-xl shadow-lg shadow-sky-600/30 transition-all flex items-center gap-2 cursor-pointer"
              >
                <Play className="w-4 h-4 fill-white" />
                시운전 출항
              </button>
            </div>
          </div>
        )}

        {/* GAMEOVER Overlay */}
        {gameState === "GAMEOVER" && (
          <div className="absolute inset-0 bg-slate-950/88 backdrop-blur-md flex flex-col items-center justify-center p-5 text-center z-20 animate-in fade-in zoom-in-95">
            <div className="w-14 h-14 rounded-2xl bg-amber-500/20 border border-amber-500/30 flex items-center justify-center mb-2 text-amber-400">
              <Award className="w-8 h-8" />
            </div>
            <h3 className="text-lg sm:text-xl font-black text-white mb-1">시운전 작전 종료</h3>
            <div className="text-2xl sm:text-3xl font-black text-amber-300 mb-2 tabular-nums">
              {score.toLocaleString()}점
            </div>
            <p className="text-xs text-slate-300 mb-5 tabular-nums">
              항행 거리 {distanceMeters.toLocaleString()}m · 최대 {stateRef.current.maxCombo}콤보 · 아슬아슬 회피 {stateRef.current.nearMissCount}회
            </p>

            <button
              onClick={startGame}
              className="px-7 py-2.5 bg-sky-600 hover:bg-sky-500 active:scale-95 text-white font-black text-sm rounded-xl shadow-lg shadow-sky-600/30 transition-all flex items-center gap-2 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              다시 출항하기
            </button>
          </div>
        )}
      </div>

      {/* Bottom Controls + Eco-Turbo Energy Meter */}
      <div className="flex items-center justify-between px-3 py-2 bg-slate-900 border-t border-slate-800 shrink-0 z-10 gap-3">
        <div className="flex gap-1.5">
          <button
            onPointerDown={() => (keysRef.current.left = true)}
            onPointerUp={() => (keysRef.current.left = false)}
            onPointerLeave={() => (keysRef.current.left = false)}
            className="w-11 h-9 bg-slate-800 active:bg-slate-700 border border-slate-700 rounded-lg flex items-center justify-center text-slate-200 active:scale-95 transition-transform cursor-pointer"
            title="좌현 조타"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <button
            onPointerDown={() => (keysRef.current.right = true)}
            onPointerUp={() => (keysRef.current.right = false)}
            onPointerLeave={() => (keysRef.current.right = false)}
            className="w-11 h-9 bg-slate-800 active:bg-slate-700 border border-slate-700 rounded-lg flex items-center justify-center text-slate-200 active:scale-95 transition-transform cursor-pointer"
            title="우현 조타"
          >
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        {/* Turbo Energy Bar */}
        <div className="flex-1 max-w-xs hidden sm:flex flex-col gap-1">
          <div className="flex items-center justify-between text-[11px] font-bold">
            <span className="text-cyan-300">에코 터보 실드 에너지</span>
            <span className="text-slate-300 tabular-nums">{turboCharge}%</span>
          </div>
          <div className="w-full h-2 bg-slate-800 rounded-full overflow-hidden border border-slate-700">
            <div
              className="h-full bg-gradient-to-r from-cyan-500 to-emerald-400 transition-all duration-100"
              style={{ width: `${turboCharge}%` }}
            />
          </div>
        </div>

        <button
          onPointerDown={() => (keysRef.current.boost = true)}
          onPointerUp={() => (keysRef.current.boost = false)}
          onPointerLeave={() => (keysRef.current.boost = false)}
          disabled={turboCharge <= 0}
          className="px-4 h-9 bg-cyan-600 hover:bg-cyan-500 active:bg-cyan-400 disabled:opacity-40 border border-cyan-400/50 rounded-lg flex items-center gap-1.5 text-slate-950 font-black text-xs active:scale-95 transition-transform cursor-pointer whitespace-nowrap"
        >
          <Zap className="w-4 h-4 fill-current" />
          터보 부스트 (Space)
        </button>
      </div>
    </div>
  );
}
