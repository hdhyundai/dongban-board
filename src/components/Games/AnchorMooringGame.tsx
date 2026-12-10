import React, { useEffect, useRef, useState, useCallback } from "react";
import { GameIntroBackdrop, GameIntroBanner } from "./GameIntroVisuals";
import {
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
  Anchor,
  AlertTriangle,
  CheckCircle2,
  ArrowDown,
  ArrowUp,
} from "lucide-react";
import confetti from "canvas-confetti";
import { gameAudio } from "../../lib/gameSounds";
import { getGameCanvasFont } from "../../lib/gameFonts";
import { CanvasFXManager, setupHiDPICanvas } from "../../lib/gameEffects";
import {
  drawAtmosphericOverlay,
  drawDetailedShipTopDown,
  drawOceanSurface,
  getConcretePattern,
} from "../../lib/gameGraphics";

interface AnchorMooringGameProps {
  onFinish: (score: number) => void;
}

interface MooringLine {
  id: number;
  name: string;
  shortName: string;
  keyPull: string;
  keySlack: string;
  winchOffsetX: number; // +X is Bow (Right), -X is Stern (Left)
  winchOffsetY: number;
  bollardOffsetX: number;
  color: string;
}

const MOORING_LINES: MooringLine[] = [
  { id: 0, name: "1번 선수 헤드", shortName: "1. 선수(우)", keyPull: "1", keySlack: "Q", winchOffsetX: 145, winchOffsetY: -34, bollardOffsetX: 210, color: "#38bdf8" },
  { id: 1, name: "2번 선수 횡줄", shortName: "2. 선수중앙", keyPull: "2", keySlack: "W", winchOffsetX: 55, winchOffsetY: -34, bollardOffsetX: 70, color: "#fbbf24" },
  { id: 2, name: "3번 선미 횡줄", shortName: "3. 선미중앙", keyPull: "3", keySlack: "E", winchOffsetX: -55, winchOffsetY: -34, bollardOffsetX: -70, color: "#a855f7" },
  { id: 3, name: "4번 선미 스턴", shortName: "4. 선미(좌)", keyPull: "4", keySlack: "R", winchOffsetX: -145, winchOffsetY: -34, bollardOffsetX: -210, color: "#34d399" },
];

const HOLD_TARGET_SEC = 3.5;
const SHIP_HALF_H = 38;

export default function AnchorMooringGame({ onFinish }: AnchorMooringGameProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fxRef = useRef<CanvasFXManager>(new CanvasFXManager());

  const [gameState, setGameState] = useState<"READY" | "PLAYING" | "GAMEOVER">("READY");
  const [score, setScore] = useState(0);
  const [distanceToQuayM, setDistanceToQuayM] = useState(3.2);
  const [yawDeg, setYawDeg] = useState(2.0);
  const [stableHoldSec, setStableHoldSec] = useState(0);
  const [isMuted, setIsMuted] = useState(gameAudio.getMuted());
  const [alarmMsg, setAlarmMsg] = useState("");
  const [isSuccess, setIsSuccess] = useState(false);
  const [tensions, setTensions] = useState<number[]>([220, 200, 200, 220]);

  const stateRef = useRef({
    isPlaying: false,
    score: 0,
    w: 760,
    h: 420,
    dpr: 1,
    quayH: 88,
    fenderBottomY: 110,
    shipY: 220, // center Y of ship; snug contact is fenderBottomY + SHIP_HALF_H
    shipAngle: 0.035,
    vy: 6,
    vAngle: 0,
    stableTimer: 0,
    isMoored: false,
    ropes: [220, 200, 200, 220],
    targetRopes: [220, 200, 200, 220],
    lastTime: performance.now(),
  });

  const finishGame = useCallback(
    (success: boolean, reason?: string) => {
      const s = stateRef.current;
      if (!s.isPlaying) return;
      s.isPlaying = false;
      setIsSuccess(success);
      setScore(s.score);
      setGameState("GAMEOVER");
      if (reason) setAlarmMsg(reason);

      if (success) {
        gameAudio.playVictory();
        confetti({
          particleCount: 90,
          spread: 80,
          origin: { y: 0.6 },
          colors: ["#38BDF8", "#00A352", "#FBBF24", "#FFFFFF"],
        });
      } else {
        gameAudio.playFailure();
      }
      onFinish(s.score);
    },
    [onFinish]
  );

  const toggleSound = (e: React.MouseEvent) => {
    e.stopPropagation();
    const muted = gameAudio.toggleMute();
    setIsMuted(muted);
  };

  const startGame = () => {
    const s = stateRef.current;
    fxRef.current.reset();
    const minShipY = s.fenderBottomY + SHIP_HALF_H;
    s.score = 0;
    s.shipY = minShipY + 70; // ~3.2m offshore
    s.shipAngle = 0.04; // slight bow-down tilt (~2.3 deg)
    s.vy = 4;
    s.vAngle = 0;
    s.stableTimer = 0;
    s.isMoored = false;
    s.isPlaying = true;
    s.lastTime = performance.now();

    const initialTensions = [220, 200, 200, 220];
    s.ropes = [...initialTensions];
    s.targetRopes = [...initialTensions];

    setTensions(initialTensions);
    setScore(0);
    setDistanceToQuayM(3.2);
    setYawDeg(2.3);
    setStableHoldSec(0);
    setAlarmMsg("");
    setIsSuccess(false);
    setGameState("PLAYING");

    gameAudio.playStart();
  };

  const adjustRopeTension = useCallback((idx: number, deltaKN: number) => {
    const s = stateRef.current;
    if (!s.isPlaying) return;
    const newTarget = Math.max(0, Math.min(840, s.targetRopes[idx] + deltaKN));
    s.targetRopes[idx] = newTarget;
    s.ropes[idx] = Math.max(0, Math.min(840, s.ropes[idx] + deltaKN * 0.65));
    setTensions([...s.targetRopes]);
    gameAudio.playWinchCrank();
  }, []);

  const heaveAllEqual = useCallback((deltaKN: number) => {
    const s = stateRef.current;
    if (!s.isPlaying) return;
    for (let i = 0; i < 4; i++) {
      s.targetRopes[i] = Math.max(0, Math.min(840, s.targetRopes[i] + deltaKN));
      s.ropes[i] = Math.max(0, Math.min(840, s.ropes[i] + deltaKN * 0.65));
    }
    setTensions([...s.targetRopes]);
    gameAudio.playWinchCrank();
  }, []);

  // Keyboard shortcuts: 1-4 pull, Q/W/E/R slack, Space equal heave
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!stateRef.current.isPlaying) return;
      if (e.code === "Space") {
        e.preventDefault();
        heaveAllEqual(e.shiftKey ? -45 : 45);
        return;
      }
      const delta = e.shiftKey ? -50 : 50;
      if (e.key === "1") adjustRopeTension(0, delta);
      else if (e.key === "2") adjustRopeTension(1, delta);
      else if (e.key === "3") adjustRopeTension(2, delta);
      else if (e.key === "4") adjustRopeTension(3, delta);
      else if (e.key === "q" || e.key === "Q") adjustRopeTension(0, -50);
      else if (e.key === "w" || e.key === "W") adjustRopeTension(1, -50);
      else if (e.key === "e" || e.key === "E") adjustRopeTension(2, -50);
      else if (e.key === "r" || e.key === "R") adjustRopeTension(3, -50);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [adjustRopeTension, heaveAllEqual]);

  // Persistent Canvas Render & Physics Loop (never tears down on gameState changes!)
  useEffect(() => {
    const canvas = canvasRef.current;
    const container = mountRef.current;
    if (!canvas || !container) return;

    let animId = 0;
    let lastHudSync = 0;

    const resize = () => {
      const rect = container.getBoundingClientRect();
      if (rect.width < 60 || rect.height < 60) return;
      const { w, h, dpr } = setupHiDPICanvas(canvas, rect.width, rect.height, 2);
      const s = stateRef.current;
      s.w = w;
      s.h = h;
      s.dpr = dpr;
      s.quayH = Math.max(74, Math.round(h * 0.22));
      s.fenderBottomY = s.quayH + 22;
      if (!s.isPlaying) {
        s.shipY = s.fenderBottomY + SHIP_HALF_H + 68;
      }
    };

    const ro = new ResizeObserver(() => resize());
    ro.observe(container);
    resize();

    const render = (now: number) => {
      const s = stateRef.current;
      const rawDt = Math.min((now - s.lastTime) / 1000, 0.05);
      s.lastTime = now;
      const fx = fxRef.current;
      const dt = fx.step(rawDt);

      const { w, h, dpr, quayH, fenderBottomY } = s;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const midX = w / 2;
      const minShipY = fenderBottomY + SHIP_HALF_H; // exact hull-edge contact against Yokohama fenders

      if (s.isPlaying && dt > 0) {
        const tidalSurgeForce = 24 + Math.sin(now * 0.0018) * 3.8;
        const windYawMoment = Math.sin(now * 0.0015) * 0.0055;

        for (let i = 0; i < 4; i++) {
          s.ropes[i] += (s.targetRopes[i] - s.ropes[i]) * Math.min(1, 10 * dt);
        }

        // Line snap check (> 820 kN)
        for (let i = 0; i < 4; i++) {
          if (s.ropes[i] >= 820) {
            fx.triggerShake(10, 0.3);
            fx.triggerFlash("#ef4444", 0.3);
            finishGame(false, `${MOORING_LINES[i].name} 과장력 파단 (820 kN 초과)!`);
            break;
          }
        }

        // CORRECTED PHYSICS:
        // Bow (lines 0, 1) is on RIGHT (+X). Pulling Bow UP rotates ship COUNTER-CLOCKWISE (-angle)!
        // Stern (lines 2, 3) is on LEFT (-X). Pulling Stern UP rotates ship CLOCKWISE (+angle)!
        const bowInwardForce = (s.ropes[0] * 0.8 + s.ropes[1] * 1.0) * 0.025;
        const sternInwardForce = (s.ropes[3] * 0.8 + s.ropes[2] * 1.0) * 0.025;
        const totalInwardForce = bowInwardForce + sternInwardForce;

        // Vertical motion: tidal surge pushes DOWN (+), ropes pull UP (-)
        const netAccY = tidalSurgeForce - totalInwardForce;
        s.vy += netAccY * dt * 2.1;
        s.vy *= Math.pow(0.91, dt * 60);
        s.shipY += s.vy * dt * 4.2;

        // Corrected Yaw Torque: stern pull -> +angle, bow pull -> -angle!
        const torque = (sternInwardForce - bowInwardForce) * 0.0032 + windYawMoment;
        s.vAngle += torque * dt * 14;
        s.vAngle *= Math.pow(0.87, dt * 60);
        s.shipAngle += s.vAngle * dt;
        s.shipAngle = Math.max(-0.28, Math.min(0.28, s.shipAngle));

        // Hull-to-Fender Contact Physics (no clipping into concrete quay!)
        if (s.shipY <= minShipY) {
          const impactSpeed = Math.abs(s.vy);
          s.shipY = minShipY;
          if (impactSpeed > 28) {
            fx.triggerShake(10, 0.28);
            fx.triggerFlash("#ef4444", 0.3);
            finishGame(false, "방충재 과속 충돌! 너무 강하게 당겨 펜더가 파손되었습니다.");
          } else if (impactSpeed > 6) {
            fx.triggerShake(2.5, 0.1);
            gameAudio.playSplash();
          }
          s.vy = 0;
        }

        const currentDistM = Math.max(0, +((s.shipY - minShipY) / 22).toFixed(2));
        const currentYawDeg = +((s.shipAngle * 180) / Math.PI).toFixed(1);

        if (currentDistM > 7.2) {
          finishGame(false, "조류에 밀려 안벽 계류 한계선(7.2m)을 이탈했습니다.");
        }

        const isParallel = Math.abs(currentYawDeg) <= 2.0;
        const isSnug = currentDistM <= 0.6;
        const allLinesGood = s.ropes.every((t) => t >= 220 && t <= 680);

        if (isParallel && isSnug && allLinesGood) {
          s.stableTimer += dt;
          s.score += Math.round(dt * 300);

          if (s.stableTimer >= HOLD_TARGET_SEC && !s.isMoored) {
            s.isMoored = true;
            s.score += 3500;
            setStableHoldSec(HOLD_TARGET_SEC);
            setScore(s.score);
            finishGame(true);
          }
        } else {
          s.stableTimer = Math.max(0, s.stableTimer - dt * 0.9);
        }

        if (now - lastHudSync > 85) {
          lastHudSync = now;
          setDistanceToQuayM(currentDistM);
          setYawDeg(currentYawDeg);
          setStableHoldSec(+s.stableTimer.toFixed(1));
          setScore(s.score);
        }
      }

      // ---------------- RENDER ----------------
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const shake = fx.getShakeOffset();
      ctx.translate(shake.x, shake.y);

      // 1. Layered Harbor Ocean Surface
      drawOceanSurface(ctx, w, h, now * 0.001, {
        scrollX: now * 0.012,
        style: "harbor",
        waveAmp: 0.72,
      });

      // 2. Textured Concrete Mooring Quay Apron with Crane Rails & Bollards
      const concretePat = getConcretePattern(ctx, "dark");
      ctx.fillStyle = concretePat || "#334155";
      ctx.fillRect(0, 0, w, quayH);
      // Quay concrete coping & drop shadow onto water
      ctx.fillStyle = "rgba(2, 6, 23, 0.42)";
      ctx.fillRect(0, quayH, w, 10);
      ctx.fillStyle = "#1e293b";
      ctx.fillRect(0, quayH - 5, w, 5);

      // Steel gantry crane rail embedded in quay apron
      ctx.fillStyle = "#64748b";
      ctx.fillRect(0, quayH - 42, w, 2.5);
      ctx.fillStyle = "rgba(2, 6, 23, 0.5)";
      ctx.fillRect(0, quayH - 39.5, w, 1.5);

      // Industrial safety curb stripe
      for (let sx = 0; sx < w; sx += 28) {
        ctx.fillStyle = (sx / 28) % 2 === 0 ? "#eab308" : "#0f172a";
        ctx.fillRect(sx, quayH - 12, 28, 7);
      }

      // Detailed Cast-Iron Pier Bollards
      const scaleX = Math.min(1, (w - 60) / 480);
      MOORING_LINES.forEach((line) => {
        const bx = midX + line.bollardOffsetX * scaleX;
        const by = quayH - 28;
        // Base flange shadow & steel plate
        ctx.fillStyle = "rgba(2, 6, 23, 0.6)";
        ctx.beginPath();
        ctx.arc(bx + 2, by + 2, 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#1e293b";
        ctx.beginPath();
        ctx.arc(bx, by, 9.5, 0, Math.PI * 2);
        ctx.fill();
        // Specular bollard cap
        const capGrad = ctx.createRadialGradient(bx - 2, by - 2, 1, bx, by, 6);
        capGrad.addColorStop(0, "#ffffff");
        capGrad.addColorStop(0.4, line.color);
        capGrad.addColorStop(1, "#0f172a");
        ctx.fillStyle = capGrad;
        ctx.beginPath();
        ctx.arc(bx, by, 5.8, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = "#e2e8f0";
        ctx.font = getGameCanvasFont(10, "bold");
        ctx.textAlign = "center";
        ctx.fillText(`#${line.id + 1}`, bx, by - 14);
      });

      // 3. Ribbed Yokohama Pneumatic Rubber Fenders (compress visually on ship contact)
      const distPx = Math.max(0, s.shipY - minShipY);
      const fenderSquish = Math.max(0, 1 - distPx / 12) * 5;
      for (let fxOff = -190; fxOff <= 190; fxOff += 95) {
        const fxPos = midX + fxOff * scaleX;
        const fw = 34 + fenderSquish * 0.8;
        const fh = 22 - fenderSquish;
        // Foam ripple around fender waterline
        ctx.strokeStyle = fenderSquish > 1.5 ? "rgba(167, 243, 208, 0.5)" : "rgba(224, 242, 254, 0.25)";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.roundRect(fxPos - fw / 2 - 3, quayH - 1, fw + 6, fh + 4, 8);
        ctx.stroke();

        const fGrad = ctx.createLinearGradient(fxPos, quayH, fxPos, quayH + fh);
        fGrad.addColorStop(0, "#3f3f46");
        fGrad.addColorStop(0.4, "#18181b");
        fGrad.addColorStop(1, "#09090b");
        ctx.fillStyle = fGrad;
        ctx.beginPath();
        ctx.roundRect(fxPos - fw / 2, quayH, fw, fh, 7);
        ctx.fill();

        // Rubber tire-net ribs
        ctx.strokeStyle = "rgba(161, 161, 170, 0.42)";
        ctx.lineWidth = 1.2;
        for (let rx = fxPos - fw * 0.3; rx <= fxPos + fw * 0.3; rx += fw * 0.2) {
          ctx.beginPath();
          ctx.moveTo(rx, quayH + 2);
          ctx.lineTo(rx, quayH + fh - 2);
          ctx.stroke();
        }
        ctx.strokeStyle = fenderSquish > 1.5 ? "#34d399" : "#71717a";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.roundRect(fxPos - fw / 2, quayH, fw, fh, 7);
        ctx.stroke();
      }

      // 4. Mooring Ropes (Catenary sag when slack, glowing vibration when >700kN)
      const cosA = Math.cos(s.shipAngle);
      const sinA = Math.sin(s.shipAngle);

      MOORING_LINES.forEach((line, idx) => {
        const tension = s.ropes[idx];
        const lx = line.winchOffsetX * scaleX;
        const ly = line.winchOffsetY;
        const wx = midX + lx * cosA - ly * sinA;
        const wy = s.shipY + lx * sinA + ly * cosA;
        const bx = midX + line.bollardOffsetX * scaleX;
        const by = quayH - 28;

        let lineColor = line.color;
        if (tension > 700) lineColor = "#ef4444";
        else if (tension >= 220 && tension <= 680) lineColor = "#22c55e";
        else lineColor = "#38bdf8";

        const mx = (bx + wx) / 2;
        const my = (by + wy) / 2;
        const slackSag = tension < 220 ? ((220 - tension) / 220) * 16 : 0;
        const vib = tension > 700 ? Math.sin(now * 0.08 + idx) * 4.5 : 0;

        if (tension > 700) {
          ctx.strokeStyle = "rgba(239, 68, 68, 0.35)";
          ctx.lineWidth = 8;
          ctx.beginPath();
          ctx.moveTo(bx, by);
          ctx.quadraticCurveTo(mx + vib, my + vib, wx, wy);
          ctx.stroke();
        }

        ctx.strokeStyle = lineColor;
        ctx.lineWidth = 2.4 + (tension / 840) * 2.4;
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.quadraticCurveTo(mx + vib, my + slackSag + vib, wx, wy);
        ctx.stroke();

        ctx.fillStyle = "#1e293b";
        ctx.beginPath();
        ctx.arc(wx, wy, 5.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "#e2e8f0";
        ctx.lineWidth = 1.5;
        ctx.stroke();
      });

      // 5. High-Detail HD Hyundai Samho Container Vessel Hull (Bow facing Right +X)
      ctx.save();
      ctx.translate(midX, s.shipY);
      ctx.rotate(s.shipAngle);

      const hw = 195 * scaleX;
      ctx.save();
      ctx.rotate(Math.PI / 2); // Point -Y bow cleanly to +X (Right)
      drawDetailedShipTopDown(ctx, {
        length: hw * 2.08,
        beam: SHIP_HALF_H * 2,
        type: "container",
        hullColor: "#002C6C",
        deckColor: "#0f294a",
        time: now * 0.001,
        speedRatio: 0.08,
      });
      ctx.restore();

      // Clear Stern(선미) / Bow(선수) control badges on hull
      const drawHullTag = (tx: number, text: string) => {
        ctx.fillStyle = "rgba(2, 6, 23, 0.78)";
        ctx.beginPath();
        ctx.roundRect(tx - 46, -10, 92, 20, 6);
        ctx.fill();
        ctx.strokeStyle = "rgba(148, 163, 184, 0.45)";
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = "#f8fafc";
        ctx.font = getGameCanvasFont(9.5, "black");
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(text, tx, 0.5);
      };
      drawHullTag(-hw * 0.44, "◀ 선미 (3·4번)");
      drawHullTag(hw * 0.4, "선수 (1·2번) ▶");

      ctx.restore();

      // 6. Live 3-Condition Checklist Overlay on Quay + Hold Progress Ring
      const curDistM = Math.max(0, (s.shipY - minShipY) / 22);
      const curYawDeg = (s.shipAngle * 180) / Math.PI;
      const okDist = curDistM <= 0.6;
      const okYaw = Math.abs(curYawDeg) <= 2.0;
      const okTension = s.ropes.every((t) => t >= 220 && t <= 680);

      const statusItems = [
        { text: okDist ? "✓ 밀착" : "✕ 당기기 필요", ok: okDist },
        {
          text: okYaw ? "✓ 수평" : curYawDeg > 0 ? "✕ 선수(1·2) 당김" : "✕ 선미(3·4) 당김",
          ok: okYaw,
        },
        { text: okTension ? "✓ 장력 OK" : "✕ 220~680kN", ok: okTension },
      ];

      statusItems.forEach((item, i) => {
        const sx = midX - 116 + i * 116;
        const sy = 12;
        ctx.fillStyle = item.ok ? "rgba(6, 78, 59, 0.9)" : "rgba(15, 23, 42, 0.9)";
        ctx.fillRect(sx - 53, sy, 106, 20);
        ctx.strokeStyle = item.ok ? "#34d399" : "#f59e0b";
        ctx.lineWidth = 1.2;
        ctx.strokeRect(sx - 53, sy, 106, 20);
        ctx.fillStyle = item.ok ? "#a7f3d0" : "#fde68a";
        ctx.font = getGameCanvasFont(10, "bold");
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(item.text, sx, sy + 10);
      });

      // Hold Lock Ring
      if (s.stableTimer > 0) {
        const ratio = Math.min(1, s.stableTimer / HOLD_TARGET_SEC);
        const rx = midX;
        const ry = Math.min(h - 32, s.shipY + SHIP_HALF_H + 34);
        ctx.fillStyle = "rgba(2, 6, 23, 0.88)";
        ctx.beginPath();
        ctx.arc(rx, ry, 23, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "#334155";
        ctx.lineWidth = 4;
        ctx.stroke();

        ctx.strokeStyle = "#34d399";
        ctx.lineWidth = 4;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.arc(rx, ry, 23, -Math.PI / 2, -Math.PI / 2 + ratio * Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = "#34d399";
        ctx.font = getGameCanvasFont(10, "black", true);
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(`${Math.round(ratio * 100)}%`, rx, ry);
      }

      drawAtmosphericOverlay(ctx, w, h, { vignette: 0.24 });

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
  }, [finishGame]);

  return (
    <div className="w-full h-full flex flex-col bg-slate-950 text-white rounded-xl lg:rounded-2xl border border-slate-800 shadow-2xl overflow-hidden select-none font-hd">
      {/* Compact Header HUD */}
      <div className="w-full bg-slate-900 border-b border-slate-800 px-3 py-2 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-blue-500 to-cyan-600 flex items-center justify-center shrink-0">
            <Anchor className="w-4 h-4 text-white" />
          </div>
          <h3 className="font-black text-xs sm:text-sm text-white">안벽 4-포인트 윈치 계류</h3>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 text-xs font-semibold">
          <div className="bg-slate-800 px-2 py-1 rounded-md border border-slate-700 tabular-nums">
            <span className="text-[10px] text-slate-400 mr-1">거리</span>
            <span className={`font-black ${distanceToQuayM <= 0.6 ? "text-emerald-400" : "text-cyan-300"}`}>
              {distanceToQuayM}m
            </span>
          </div>
          <div className="bg-slate-800 px-2 py-1 rounded-md border border-slate-700 tabular-nums">
            <span className="text-[10px] text-slate-400 mr-1">편각</span>
            <span className={`font-black ${Math.abs(yawDeg) <= 2.0 ? "text-emerald-400" : "text-amber-300"}`}>
              {yawDeg > 0 ? `+${yawDeg}°` : `${yawDeg}°`}
            </span>
          </div>
          <div className="bg-slate-800 px-2 py-1 rounded-md border border-slate-700 tabular-nums">
            <span className="text-[10px] text-slate-400 mr-1">유지</span>
            <span className="font-black text-emerald-400">{stableHoldSec}s/{HOLD_TARGET_SEC}s</span>
          </div>
          <div className="bg-sky-950/80 px-2.5 py-1 rounded-md border border-sky-700 tabular-nums">
            <span className="font-black text-amber-300">{score.toLocaleString()}점</span>
          </div>
          <button
            onClick={toggleSound}
            className="p-1.5 bg-slate-800 hover:bg-slate-700 rounded-lg border border-slate-700 text-slate-300 cursor-pointer"
          >
            {isMuted ? <VolumeX className="w-3.5 h-3.5 text-rose-400" /> : <Volume2 className="w-3.5 h-3.5 text-emerald-400" />}
          </button>
        </div>
      </div>

      {/* Main Canvas Viewport */}
      <div ref={mountRef} className="w-full relative flex-1 min-h-0 overflow-hidden bg-slate-950">
        <canvas ref={canvasRef} className="absolute inset-0 block w-full h-full" />

        {/* Crisp 3-Step READY Overlay */}
        {gameState === "READY" && (
          <div className="absolute inset-0 bg-slate-950/90 backdrop-blur-sm flex flex-col items-center justify-center p-4 sm:p-5 text-center z-20 overflow-y-auto">
            <GameIntroBackdrop gameId="mooring" />

            <div className="relative z-10 flex flex-col items-center w-full max-w-[500px]">
              <GameIntroBanner
                gameId="mooring"
                title="안벽 4-포인트 윈치 계류"
                subtitle="4개 윈치로 선박을 안벽 펜더에 수평으로 밀착시켜 3.5초간 유지하세요."
                icon={<Anchor className="w-3.5 h-3.5" />}
              />

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 w-full mb-4 text-left">
                <div className="bg-slate-900/85 backdrop-blur-md border border-white/10 rounded-xl p-2.5 shadow-lg">
                  <div className="text-[11px] font-black text-sky-400 mb-0.5">[1·2·3·4] / 버튼</div>
                  <div className="text-xs font-bold text-white">개별 윈치 당김</div>
                  <div className="text-[11px] text-slate-300 mt-0.5">[Q·W·E·R]로 줄 풀기</div>
                </div>
                <div className="bg-slate-900/85 backdrop-blur-md border border-white/10 rounded-xl p-2.5 shadow-lg">
                  <div className="text-[11px] font-black text-amber-400 mb-0.5">[Space] 균등 당김</div>
                  <div className="text-xs font-bold text-white">4줄 동시 당기기</div>
                  <div className="text-[11px] text-slate-300 mt-0.5">좌(선미)·우(선수) 기울기 보정</div>
                </div>
                <div className="bg-slate-900/85 backdrop-blur-md border border-white/10 rounded-xl p-2.5 shadow-lg">
                  <div className="text-[11px] font-black text-emerald-400 mb-0.5">완료 조건 (3.5초)</div>
                  <div className="text-xs font-bold text-white">거리 0.6m · 편각 ±2°</div>
                  <div className="text-[11px] text-slate-300 mt-0.5">장력 220~680kN (820 초과 파단)</div>
                </div>
              </div>

              <button
                onClick={startGame}
                className="px-7 py-2.5 bg-gradient-to-r from-sky-500 to-blue-600 hover:from-sky-400 hover:to-blue-500 text-white font-black text-sm rounded-xl shadow-lg active:scale-95 transition-all flex items-center gap-2 cursor-pointer"
              >
                <Play className="w-4 h-4 fill-white" />
                계류 작전 시작
              </button>
            </div>
          </div>
        )}

        {/* Game Over / Victory Overlay */}
        {gameState === "GAMEOVER" && (
          <div className="absolute inset-0 bg-slate-950/90 backdrop-blur-md flex flex-col items-center justify-center p-5 text-center z-20 animate-in fade-in zoom-in-95">
            {isSuccess ? (
              <>
                <div className="w-12 h-12 rounded-2xl bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center mb-2 text-emerald-400">
                  <CheckCircle2 className="w-7 h-7" />
                </div>
                <h3 className="text-lg sm:text-xl font-black text-white mb-1">안벽 완전 계류 성공!</h3>
              </>
            ) : (
              <>
                <div className="w-12 h-12 rounded-2xl bg-rose-500/20 border border-rose-500/40 flex items-center justify-center mb-2 text-rose-400">
                  <AlertTriangle className="w-7 h-7" />
                </div>
                <h3 className="text-lg sm:text-xl font-black text-white mb-1">계류 작전 실패</h3>
                <p className="text-rose-300 text-xs sm:text-sm mb-3 max-w-sm font-bold">{alarmMsg}</p>
              </>
            )}

            <div className="bg-slate-900 border border-slate-800 px-6 py-2.5 rounded-xl text-center mb-4">
              <span className="text-[10px] text-slate-400 block">최종 점수</span>
              <span className="text-2xl font-black text-sky-400 tabular-nums">{score.toLocaleString()}점</span>
            </div>
            <button
              onClick={startGame}
              className="px-6 py-2.5 bg-gradient-to-r from-sky-500 to-blue-600 hover:from-sky-400 hover:to-blue-500 text-white font-black text-sm rounded-xl active:scale-95 flex items-center gap-2 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              다시 도전하기
            </button>
          </div>
        )}
      </div>

      {/* 4-Winch Control Deck + Equal Pull Bar */}
      <div className="p-2 bg-slate-900 border-t border-slate-800 shrink-0 space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] text-slate-400 font-bold">
            안전 장력: <strong className="text-emerald-400">220~680 kN</strong> · 위험: <strong className="text-rose-400">820 kN 파단</strong>
          </span>
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => heaveAllEqual(45)}
              disabled={gameState !== "PLAYING"}
              className="px-2.5 py-1 bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-white text-[11px] font-black rounded-lg cursor-pointer active:scale-95"
            >
              전체 당김 [Space]
            </button>
            <button
              onClick={() => heaveAllEqual(-45)}
              disabled={gameState !== "PLAYING"}
              className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-300 border border-slate-700 text-[11px] font-black rounded-lg cursor-pointer active:scale-95"
            >
              전체 풀기
            </button>
          </div>
        </div>

        <div className="w-full grid grid-cols-2 sm:grid-cols-4 gap-1.5">
          {MOORING_LINES.map((line, idx) => {
            const currentTension = tensions[idx];
            const isOptimal = currentTension >= 220 && currentTension <= 680;
            const isDanger = currentTension > 700;

            return (
              <div
                key={idx}
                className={`p-2 rounded-xl border flex flex-col justify-between transition-all ${
                  isDanger
                    ? "bg-rose-950/40 border-rose-500/60"
                    : isOptimal
                    ? "bg-emerald-950/25 border-emerald-500/50"
                    : "bg-slate-950/70 border-slate-800"
                }`}
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[11px] font-black text-white truncate">{line.shortName}</span>
                  <span
                    className={`text-[11px] font-black tabular-nums ${
                      isDanger ? "text-rose-400" : isOptimal ? "text-emerald-400" : "text-amber-300"
                    }`}
                  >
                    {Math.round(currentTension)} kN
                  </span>
                </div>

                <div className="w-full bg-slate-800 h-1.5 rounded-full overflow-hidden mb-1.5">
                  <div
                    className={`h-full transition-all duration-100 ${
                      isDanger ? "bg-rose-500" : isOptimal ? "bg-emerald-400" : "bg-sky-400"
                    }`}
                    style={{ width: `${Math.min(100, (currentTension / 820) * 100)}%` }}
                  />
                </div>

                <div className="flex gap-1">
                  <button
                    onClick={() => adjustRopeTension(idx, 50)}
                    disabled={gameState !== "PLAYING"}
                    className="flex-1 py-1 bg-sky-600 hover:bg-sky-500 disabled:opacity-40 active:scale-95 text-white font-black text-[11px] rounded-md flex items-center justify-center gap-0.5 cursor-pointer"
                  >
                    <ArrowUp className="w-3 h-3" />
                    당김[{line.keyPull}]
                  </button>
                  <button
                    onClick={() => adjustRopeTension(idx, -50)}
                    disabled={gameState !== "PLAYING"}
                    className="flex-1 py-1 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 active:scale-95 text-slate-300 font-black text-[11px] rounded-md flex items-center justify-center gap-0.5 cursor-pointer border border-slate-700"
                  >
                    <ArrowDown className="w-3 h-3" />
                    풀기[{line.keySlack}]
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
