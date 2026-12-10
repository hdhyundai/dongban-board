import React, { useEffect, useRef, useState } from "react";
import { GameIntroBackdrop, GameIntroBanner } from "./GameIntroVisuals";
import { Play, RotateCcw, Volume2, VolumeX, ArrowLeftRight, Award, AlertTriangle, ShieldCheck, ArrowUp, ArrowDown, ChevronsDown } from "lucide-react";
import confetti from "canvas-confetti";
import { gameAudio } from "../../lib/gameSounds";
import { getGameCanvasFont } from "../../lib/gameFonts";
import { CanvasFXManager, setupHiDPICanvas } from "../../lib/gameEffects";
import {
  drawAtmosphericOverlay,
  drawShipyardSkyline,
  getConcretePattern,
  getSteelPattern,
} from "../../lib/gameGraphics";

interface GoliathTurnoverGameProps {
  onFinish: (score: number) => void;
}

export default function GoliathTurnoverGame({ onFinish }: GoliathTurnoverGameProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fxRef = useRef<CanvasFXManager>(new CanvasFXManager());

  const [gameState, setGameState] = useState<"READY" | "PLAYING" | "GAMEOVER" | "SUCCESS">("READY");
  const [score, setScore] = useState(0);
  const [currentAngle, setCurrentAngle] = useState(0);
  const [hoist1Tension, setHoist1Tension] = useState(450); // Tons
  const [hoist2Tension, setHoist2Tension] = useState(450); // Tons
  const [isMuted, setIsMuted] = useState(gameAudio.getMuted());
  const [timeLeft, setTimeLeft] = useState(50);
  const [guidanceMsg, setGuidanceMsg] = useState("주권(H1)을 올리고 보권(H2)을 내려 블록을 세우세요!");

  // Controller inputs
  const controlRef = useRef<{ h1Up: boolean; h1Down: boolean; h2Up: boolean; h2Down: boolean; dualDown: boolean }>({
    h1Up: false,
    h1Down: false,
    h2Up: false,
    h2Down: false,
    dualDown: false,
  });

  // Physical simulation state
  const stateRef = useRef({
    isPlaying: false,
    score: 0,
    timeLeft: 50,
    angle: 0, // 0 to 180 degrees
    angularVelocity: 0,
    h1Y: 180, // Main hoist hook Y (in canvas space)
    h2Y: 180, // Aux hoist hook Y (in canvas space)
    tension1: 450,
    tension2: 450,
    overloadCount: 0,
    smoothnessScore: 1200,
    screenW: 800,
    screenH: 520,
    lastTime: performance.now(),
  });

  const toggleSound = (e: React.MouseEvent) => {
    e.stopPropagation();
    const muted = gameAudio.toggleMute();
    setIsMuted(muted);
  };

  const startGame = () => {
    stateRef.current.isPlaying = true;
    stateRef.current.score = 0;
    stateRef.current.timeLeft = 50;
    stateRef.current.angle = 0;
    stateRef.current.angularVelocity = 0;
    stateRef.current.h1Y = 190;
    stateRef.current.h2Y = 190;
    stateRef.current.tension1 = 450;
    stateRef.current.tension2 = 450;
    stateRef.current.overloadCount = 0;
    stateRef.current.smoothnessScore = 1400;
    stateRef.current.lastTime = performance.now();
    fxRef.current.reset();

    setGameState("PLAYING");
    setScore(0);
    setCurrentAngle(0);
    setHoist1Tension(450);
    setHoist2Tension(450);
    setTimeLeft(50);
    setGuidanceMsg("주권(H1)을 올리고 보권(H2)을 내려 블록을 세우세요!");

    gameAudio.playStart();
  };

  const handleGameOver = (isSuccess: boolean) => {
    if (!stateRef.current.isPlaying) return;
    stateRef.current.isPlaying = false;

    let finalScore = 0;
    if (isSuccess) {
      const anglePrecision = Math.max(0, 2500 - Math.abs(180 - stateRef.current.angle) * 350);
      const timeBonus = Math.floor(stateRef.current.timeLeft * 30);
      const smoothness = Math.max(0, Math.floor(stateRef.current.smoothnessScore));
      finalScore = Math.floor(anglePrecision + timeBonus + smoothness);

      setGameState("SUCCESS");
      gameAudio.playVictory();
      confetti({ particleCount: 90, spread: 80, origin: { y: 0.6 } });
    } else {
      finalScore = Math.max(100, Math.floor(stateRef.current.angle * 6));
      setGameState("GAMEOVER");
      gameAudio.playFailure();
    }

    setScore(finalScore);
    onFinish(finalScore);
  };

  // Keyboard controls
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (k === "q") controlRef.current.h1Up = true;
      if (k === "a") controlRef.current.h1Down = true;
      if (k === "w" || k === "e") controlRef.current.h2Up = true;
      if (k === "s" || k === "d") controlRef.current.h2Down = true;
      if (e.code === "Space" || e.key === " ") {
        e.preventDefault();
        controlRef.current.dualDown = true;
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (k === "q") controlRef.current.h1Up = false;
      if (k === "a") controlRef.current.h1Down = false;
      if (k === "w" || k === "e") controlRef.current.h2Up = false;
      if (k === "s" || k === "d") controlRef.current.h2Down = false;
      if (e.code === "Space" || e.key === " ") {
        e.preventDefault();
        controlRef.current.dualDown = false;
      }
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, []);

  // Main 2D Loop & Responsive Resize
  useEffect(() => {
    const canvas = canvasRef.current;
    const container = mountRef.current;
    if (!canvas || !container) return;

    let animId = 0;
    let lastHudSync = 0;

    const resize = () => {
      const rect = container.getBoundingClientRect();
      if (rect.width < 60 || rect.height < 60) return;
      const { w, h } = setupHiDPICanvas(canvas, rect.width, rect.height, 2);
      stateRef.current.screenW = w;
      stateRef.current.screenH = h;
    };

    const ro = new ResizeObserver(() => resize());
    ro.observe(container);
    resize();

    const render = (time: number) => {
      const rawDt = Math.min((time - stateRef.current.lastTime) / 1000, 0.06);
      stateRef.current.lastTime = time;
      const fx = fxRef.current;
      const dt = fx.step(rawDt);

      const s = stateRef.current;
      const c = controlRef.current;
      const w = s.screenW;
      const h = s.screenH;

      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const shake = fx.getShakeOffset();
      ctx.translate(shake.x, shake.y);

      // Update simulation if PLAYING
      if (s.isPlaying) {
        s.timeLeft -= dt;
        if (s.timeLeft <= 0) {
          handleGameOver(false);
        }

        // Hoist speeds
        const hoistSpeed = 95;
        if (c.dualDown) {
          // Lower both hoists together and gently level their heights when approaching 180°
          s.h1Y += hoistSpeed * dt * 0.95;
          s.h2Y += hoistSpeed * dt * 0.95;
          if (s.angle >= 170) {
            const avgY = (s.h1Y + s.h2Y) / 2;
            s.h1Y += (avgY - s.h1Y) * Math.min(1, dt * 4.5);
            s.h2Y += (avgY - s.h2Y) * Math.min(1, dt * 4.5);
          }
        } else {
          if (c.h1Up) s.h1Y -= hoistSpeed * dt;
          if (c.h1Down) s.h1Y += hoistSpeed * dt;
          if (c.h2Up) s.h2Y -= hoistSpeed * dt;
          if (c.h2Down) s.h2Y += hoistSpeed * dt;
        }

        // Cable limits in canvas space
        const minY = 80;
        const maxY = h - 90;
        s.h1Y = Math.max(minY, Math.min(maxY, s.h1Y));
        s.h2Y = Math.max(minY, Math.min(maxY, s.h2Y));

        // Differential height between the two hoists
        const deltaH = s.h2Y - s.h1Y;

        // Realistic Turnover Torque Dynamics
        const drivingTorque = (deltaH / 40) * 18.0;
        const rad = (s.angle * Math.PI) / 180;
        const gravityEffect = Math.sin(rad * 2) * 4.5;

        // When lowering at ~180°, stabilize rotation cleanly toward 180°
        if (c.dualDown && s.angle >= 172) {
          const stabilize = (180 - s.angle) * 2.4;
          s.angularVelocity += (stabilize - s.angularVelocity * 4.0) * dt * 4;
        } else {
          const targetAngVel = drivingTorque + (s.angle > 15 && s.angle < 165 ? gravityEffect : 0);
          s.angularVelocity += (targetAngVel - s.angularVelocity * 2.5) * dt * 4;
        }

        // Update angle & damp velocity at physical end-stops
        s.angle += s.angularVelocity * dt;
        if (s.angle <= 0) {
          s.angle = 0;
          if (s.angularVelocity < 0) s.angularVelocity = 0;
        } else if (s.angle >= 182) {
          s.angle = 182;
          if (s.angularVelocity > 0) s.angularVelocity = 0;
        }

        // Dynamic Cable Tension Calculation (900T Total Load)
        const tiltShift = Math.sin(rad) * 200 + s.angularVelocity * 3.2;
        const t1 = 450 + tiltShift;
        const t2 = 900 - t1;

        s.tension1 = Math.max(100, Math.min(880, Math.round(t1)));
        s.tension2 = Math.max(100, Math.min(880, Math.round(t2)));

        // Overload alarm & sparks
        if (s.tension1 > 820 || s.tension2 > 820) {
          s.overloadCount += dt;
          s.smoothnessScore -= dt * 70;
          if (Math.random() < 0.35) {
            const sx = s.tension1 > 820 ? w / 2 - Math.max(70, w * 0.18) : w / 2 + Math.max(70, w * 0.18);
            fx.burstSparks(sx, 68, 3, ["#ef4444", "#fbbf24", "#ffffff"], {
              speedMin: 40,
              speedMax: 130,
              gravity: 220,
            });
            fx.triggerShake(2.5, 0.08);
          }
          if (s.overloadCount > 4.0) {
            fx.triggerShake(10, 0.3);
            fx.triggerFlash("#ef4444", 0.3);
            handleGameOver(false);
          }
        } else {
          s.overloadCount = Math.max(0, s.overloadCount - dt * 2);
        }

        // Landing / Touchdown Detection
        const blockCenterY = (s.h1Y + s.h2Y) / 2 + 25;
        const blockBottomY = blockCenterY + 20;

        if (
          Math.abs(s.angle - 180) <= 5.5 &&
          Math.abs(s.angularVelocity) < 6.0 &&
          blockBottomY >= h - 75
        ) {
          fx.triggerShake(6, 0.25);
          fx.triggerFlash("#34d399", 0.26);
          fx.addRing(w / 2, h - 58, 120, "#34d399", { lineWidth: 4 });
          fx.burstSparks(w / 2, h - 58, 28, ["#34d399", "#fbbf24", "#ffffff"], {
            speedMin: 60,
            speedMax: 210,
            gravity: 160,
          });
          setCurrentAngle(+(s.angle.toFixed(1)));
          handleGameOver(true);
        }

        // Throttled React HUD Sync (~12fps instead of 60fps re-renders)
        if (time - lastHudSync > 85) {
          lastHudSync = time;
          setCurrentAngle(+(s.angle.toFixed(1)));
          setHoist1Tension(s.tension1);
          setHoist2Tension(s.tension2);
          setTimeLeft(Math.max(0, Math.ceil(s.timeLeft)));
          if (s.angle < 80) {
            setGuidanceMsg("주권(H1)을 올리고 보권(H2)을 내려 블록을 세우세요!");
          } else if (s.angle < 168) {
            setGuidanceMsg("사점 통과 완료! 180° 수평을 향해 계속 회전시키세요!");
          } else {
            setGuidanceMsg("★ 180° 반전 성공! [동시 하강]으로 도크 받침대에 부드럽게 안착시키세요!");
          }
        }
      }

      // --- RENDERING ---
      const dockFloorY = h - 42;

      // 1. Atmospheric HD Hyundai Samho Yeongam Shipyard Twilight Skyline & Floodlights
      drawShipyardSkyline(ctx, w, h, dockFloorY, time * 0.001, { theme: "twilight" });

      // Volumetric gantry overhead work-light cone
      const beamGrad = ctx.createRadialGradient(w / 2, 56, 12, w / 2, h * 0.56, w * 0.56);
      beamGrad.addColorStop(0, "rgba(254, 240, 138, 0.14)");
      beamGrad.addColorStop(0.55, "rgba(56, 189, 248, 0.06)");
      beamGrad.addColorStop(1, "rgba(250, 204, 21, 0)");
      ctx.fillStyle = beamGrad;
      ctx.fillRect(0, 48, w, h - 48);

      // Green Laser Touchdown Alignment Zone when block is at 180° ± 5.5°
      if (Math.abs(s.angle - 180) <= 5.5) {
        const alignGrad = ctx.createLinearGradient(0, h - 190, 0, dockFloorY);
        alignGrad.addColorStop(0, "rgba(34, 197, 94, 0)");
        alignGrad.addColorStop(1, "rgba(34, 197, 94, 0.28)");
        ctx.fillStyle = alignGrad;
        ctx.fillRect(w / 2 - 145, h - 190, 290, dockFloorY - (h - 190));
      }

      // Textured Concrete Drydock Floor & Hazard Curb
      const concretePat = getConcretePattern(ctx, "dark");
      ctx.fillStyle = concretePat || "#1e293b";
      ctx.fillRect(0, dockFloorY, w, 46);
      for (let sx = 0; sx < w; sx += 26) {
        ctx.fillStyle = (sx / 26) % 2 === 0 ? "#eab308" : "#0f172a";
        ctx.fillRect(sx, dockFloorY, 26, 4);
      }

      // Beveled Concrete & Oak Timber Keel Blocks (180° Touchdown Pedestals)
      const keelW = 36;
      for (let kx = w / 2 - 130; kx <= w / 2 + 130; kx += 52) {
        const kGrad = ctx.createLinearGradient(kx - keelW / 2, dockFloorY - 14, kx + keelW / 2, dockFloorY);
        kGrad.addColorStop(0, "#64748b");
        kGrad.addColorStop(1, "#1e293b");
        ctx.fillStyle = kGrad;
        ctx.fillRect(kx - keelW / 2, dockFloorY - 14, keelW, 14);
        // Oak wood cushion cap
        ctx.fillStyle = "#b45309";
        ctx.fillRect(kx - keelW / 2, dockFloorY - 19, keelW, 5);
        ctx.fillStyle = "rgba(254, 240, 138, 0.32)";
        ctx.fillRect(kx - keelW / 2, dockFloorY - 19, keelW, 1.5);
        // Landing guide border
        ctx.strokeStyle = Math.abs(s.angle - 180) <= 5.5 ? "#4ade80" : "rgba(226, 232, 240, 0.25)";
        ctx.lineWidth = Math.abs(s.angle - 180) <= 5.5 ? 2 : 1.2;
        ctx.strokeRect(kx - keelW / 2, dockFloorY - 19, keelW, 19);
      }

      // 2. Beveled HD Hyundai Samho 1200T Goliath Crane Box-Girder Beam
      const gantryY = 48;
      const gGrad = ctx.createLinearGradient(0, gantryY - 18, 0, gantryY + 10);
      gGrad.addColorStop(0, "#fde047");
      gGrad.addColorStop(0.5, "#eab308");
      gGrad.addColorStop(1, "#a16207");
      ctx.fillStyle = gGrad;
      ctx.fillRect(14, gantryY - 18, w - 28, 26);
      ctx.fillStyle = "rgba(255, 255, 255, 0.35)";
      ctx.fillRect(14, gantryY - 18, w - 28, 3);
      ctx.strokeStyle = "#713f12";
      ctx.lineWidth = 2;
      ctx.strokeRect(14, gantryY - 18, w - 28, 26);

      // Structural Warren truss cross bracing
      ctx.strokeStyle = "rgba(15, 23, 42, 0.35)";
      ctx.lineWidth = 1.6;
      for (let tx = 26; tx < w - 40; tx += 36) {
        ctx.beginPath();
        ctx.moveTo(tx, gantryY - 18);
        ctx.lineTo(tx + 18, gantryY + 8);
        ctx.lineTo(tx + 36, gantryY - 18);
        ctx.stroke();
      }

      // Crisp Gantry Crane Nameplate
      ctx.fillStyle = "rgba(0, 44, 108, 0.9)";
      ctx.fillRect(w / 2 - 114, gantryY - 13, 228, 16);
      ctx.fillStyle = "#f8fafc";
      ctx.font = getGameCanvasFont(10.5, "black");
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("HD HYUNDAI GOLIATH CRANE 1200T", w / 2, gantryY - 4.5);
      ctx.textBaseline = "alphabetic";

      // 3. Main (H1) and Aux (H2) Dual-Sheave Trolleys & Multi-Part Wire Ropes
      const t1X = w / 2 - Math.max(70, w * 0.18);
      const t2X = w / 2 + Math.max(70, w * 0.18);

      const drawTrolley = (tx: number, label: string, accent: string) => {
        const tg = ctx.createLinearGradient(tx - 26, gantryY + 8, tx + 26, gantryY + 26);
        tg.addColorStop(0, "#334155");
        tg.addColorStop(1, "#0f172a");
        ctx.fillStyle = tg;
        ctx.fillRect(tx - 26, gantryY + 8, 52, 18);
        ctx.strokeStyle = accent;
        ctx.lineWidth = 1.5;
        ctx.strokeRect(tx - 26, gantryY + 8, 52, 18);
        ctx.fillStyle = accent;
        ctx.font = getGameCanvasFont(9, "black");
        ctx.textAlign = "center";
        ctx.fillText(label, tx, gantryY + 20);
      };

      drawTrolley(t1X, "주권 (H1)", "#38bdf8");
      drawTrolley(t2X, "보권 (H2)", "#fb923c");

      const h1Pos = { x: t1X, y: s.h1Y };
      const h2Pos = { x: t2X, y: s.h2Y };

      const drawMultiRope = (x: number, y1: number, y2: number, tension: number) => {
        const danger = tension > 820;
        if (danger) {
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          ctx.strokeStyle = "rgba(239, 68, 68, 0.45)";
          ctx.lineWidth = 10;
          ctx.beginPath();
          ctx.moveTo(x, y1);
          ctx.lineTo(x, y2);
          ctx.stroke();
          ctx.restore();
        }
        ctx.strokeStyle = danger ? "#f87171" : "#cbd5e1";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x - 4, y1);
        ctx.lineTo(x - 3, y2);
        ctx.moveTo(x + 4, y1);
        ctx.lineTo(x + 3, y2);
        ctx.stroke();
      };

      drawMultiRope(t1X, gantryY + 26, h1Pos.y - 14, s.tension1);
      drawMultiRope(t2X, gantryY + 26, h2Pos.y - 14, s.tension2);

      // Detailed Forged Crane Sheave Hook Blocks (Yellow/Black hazard striped)
      const drawHookBlock = (hx: number, hy: number) => {
        ctx.save();
        ctx.translate(hx, hy);
        const hbGrad = ctx.createLinearGradient(-12, -16, 12, 0);
        hbGrad.addColorStop(0, "#facc15");
        hbGrad.addColorStop(1, "#a16207");
        ctx.fillStyle = hbGrad;
        ctx.beginPath();
        ctx.roundRect(-11, -16, 22, 15, 3);
        ctx.fill();
        ctx.fillStyle = "#0f172a";
        ctx.fillRect(-11, -10, 22, 4);
        ctx.strokeStyle = "#fef08a";
        ctx.lineWidth = 1;
        ctx.strokeRect(-11, -16, 22, 15);
        // Forged steel J-hook
        ctx.strokeStyle = "#cbd5e1";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 3, 4.5, -Math.PI * 0.4, Math.PI * 1.15);
        ctx.stroke();
        ctx.restore();
      };

      drawHookBlock(h1Pos.x, h1Pos.y);
      drawHookBlock(h2Pos.x, h2Pos.y);

      // 4. Suspended 900-Ton Curved Brushed-Steel Ship Mega-Block
      const blockCenterX = (h1Pos.x + h2Pos.x) / 2;
      const blockCenterY = (h1Pos.y + h2Pos.y) / 2 + 25;
      const blockRad = (s.angle * Math.PI) / 180;

      ctx.save();
      ctx.translate(blockCenterX, blockCenterY);
      ctx.rotate(blockRad);

      const blockW = 166;
      const blockH = 48;

      // Cast shadow
      ctx.fillStyle = "rgba(2, 6, 23, 0.48)";
      ctx.beginPath();
      ctx.roundRect(-blockW / 2 + 4, -blockH / 2 + 5, blockW, blockH, [2, 2, 20, 20]);
      ctx.fill();

      // 3D Curved Primer-Red Shipbuilding Steel Hull Shell
      const hullGrad = ctx.createLinearGradient(0, -blockH / 2, 0, blockH / 2);
      hullGrad.addColorStop(0, "#b91c1c");
      hullGrad.addColorStop(0.45, "#991b1b");
      hullGrad.addColorStop(1, "#450a0a");
      ctx.fillStyle = hullGrad;
      ctx.beginPath();
      ctx.roundRect(-blockW / 2, -blockH / 2, blockW, blockH, [2, 2, 20, 20]);
      ctx.fill();

      // Brushed steel plate pattern overlay
      const steelPat = getSteelPattern(ctx, "mid");
      if (steelPat) {
        ctx.save();
        ctx.globalAlpha = 0.25;
        ctx.fillStyle = steelPat;
        ctx.beginPath();
        ctx.roundRect(-blockW / 2, -blockH / 2, blockW, blockH, [2, 2, 20, 20]);
        ctx.fill();
        ctx.restore();
      }

      // Internal structural stiffener frames & circular lightening cutouts
      ctx.strokeStyle = "rgba(248, 250, 252, 0.22)";
      ctx.lineWidth = 2;
      for (let sx = -blockW / 2 + 22; sx < blockW / 2 - 12; sx += 24) {
        ctx.beginPath();
        ctx.moveTo(sx, -blockH / 2 + 2);
        ctx.lineTo(sx, blockH / 2 - 7);
        ctx.stroke();
        ctx.fillStyle = "rgba(15, 23, 42, 0.55)";
        ctx.beginPath();
        ctx.arc(sx + 12, 2, 4.2, 0, Math.PI * 2);
        ctx.fill();
      }

      // Hull shell outer bevel edge
      ctx.strokeStyle = "#fca5a5";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.roundRect(-blockW / 2, -blockH / 2, blockW, blockH, [2, 2, 20, 20]);
      ctx.stroke();

      // Heavy Lifting Padeye Lugs on Port & Starboard
      for (const px of [-54, 54]) {
        ctx.fillStyle = "#fbbf24";
        ctx.beginPath();
        ctx.arc(px, 0, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#0f172a";
        ctx.beginPath();
        ctx.arc(px, 0, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }

      // Center of Gravity Marker
      ctx.beginPath();
      ctx.arc(0, 0, 9.5, 0, Math.PI * 2);
      ctx.fillStyle = "#facc15";
      ctx.fill();
      ctx.strokeStyle = "#0f172a";
      ctx.lineWidth = 1.8;
      ctx.stroke();
      ctx.fillStyle = "#0f172a";
      ctx.font = getGameCanvasFont(7.5, "black");
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("CG", 0, 0.5);

      // 180° Target Touchdown Emerald Flange
      ctx.fillStyle = "#34d399";
      ctx.fillRect(-blockW / 2 + 12, -blockH / 2 - 4, blockW - 24, 4.5);

      ctx.restore();

      // Braided Wire Slings connecting forged hooks to block padeyes
      const slingP1X = blockCenterX + Math.cos(blockRad) * -54;
      const slingP1Y = blockCenterY + Math.sin(blockRad) * -54;
      const slingP2X = blockCenterX + Math.cos(blockRad) * 54;
      const slingP2Y = blockCenterY + Math.sin(blockRad) * 54;
      ctx.strokeStyle = "#e2e8f0";
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(h1Pos.x, h1Pos.y + 4);
      ctx.lineTo(slingP1X, slingP1Y);
      ctx.moveTo(h2Pos.x, h2Pos.y + 4);
      ctx.lineTo(slingP2X, slingP2Y);
      ctx.stroke();

      // 5. Crisp Digital Inclinometer Angle Instrument Badge
      ctx.fillStyle = "rgba(15, 23, 42, 0.9)";
      ctx.beginPath();
      ctx.roundRect(w - 146, 62, 136, 70, 8);
      ctx.fill();
      ctx.strokeStyle = Math.abs(s.angle - 180) <= 5.5 ? "#34d399" : "#334155";
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = "#94a3b8";
      ctx.font = getGameCanvasFont(10, "medium");
      ctx.textAlign = "left";
      ctx.textBaseline = "alphabetic";
      ctx.fillText("현재 반전 각도:", w - 135, 80);
      ctx.fillStyle = Math.abs(s.angle - 180) <= 5.5 ? "#4ade80" : "#fbbf24";
      ctx.font = getGameCanvasFont(20, "black", true);
      ctx.fillText(`${s.angle.toFixed(1)}°`, w - 135, 105);
      ctx.fillStyle = "#38bdf8";
      ctx.font = getGameCanvasFont(9, "bold");
      ctx.fillText("목표: 180.0° 완착", w - 135, 122);

      drawAtmosphericOverlay(ctx, w, h, { vignette: 0.25 });

      fx.renderWorldFX(ctx);
      fx.renderScreenFX(ctx, w, h);

      ctx.restore(); // Restore DPR scale

      animId = requestAnimationFrame(render);
    };

    animId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(animId);
      ro.disconnect();
    };
  }, []);

  return (
    <div className="relative w-full h-full flex flex-col bg-slate-950 font-hd select-none overflow-hidden text-white">
      {/* Top Header HUD */}
      <div className="flex items-center justify-between px-3 py-2 bg-slate-900/95 border-b border-slate-800 shrink-0 z-10 backdrop-blur-md">
        <div className="flex items-center gap-2">
          <div className="p-1.5 bg-orange-500/20 text-orange-400 rounded-lg border border-orange-500/30">
            <ArrowLeftRight className="w-4 h-4" />
          </div>
          <div>
            <div className="text-xs font-black text-slate-100 flex items-center gap-1.5">
              900T 블록 턴오버 (Turnover)
              <span className="text-[10px] px-1.5 py-0.2 bg-orange-500/20 text-orange-300 rounded font-bold">
                정밀 물리 연산
              </span>
            </div>
            <div className="text-[10px] text-slate-400 hidden sm:block">
              {guidanceMsg}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-4">
          {/* Tension H1 */}
          <div className="flex items-center gap-1 bg-slate-800/80 px-2 py-1 rounded-md border border-slate-700">
            <span className="text-[10px] text-cyan-400 font-bold">H1:</span>
            <span
              className={`text-xs font-black font-mono ${
                hoist1Tension > 820 ? "text-rose-400 animate-pulse" : "text-cyan-300"
              }`}
            >
              {hoist1Tension}T
            </span>
          </div>

          {/* Tension H2 */}
          <div className="flex items-center gap-1 bg-slate-800/80 px-2 py-1 rounded-md border border-slate-700">
            <span className="text-[10px] text-orange-400 font-bold">H2:</span>
            <span
              className={`text-xs font-black font-mono ${
                hoist2Tension > 820 ? "text-rose-400 animate-pulse" : "text-orange-300"
              }`}
            >
              {hoist2Tension}T
            </span>
          </div>

          {/* Angle */}
          <div className="flex items-center gap-1 bg-slate-800/80 px-2 py-1 rounded-md border border-slate-700">
            <span className="text-[10px] text-slate-400 font-bold">각도:</span>
            <span
              className={`text-xs font-black font-mono ${
                Math.abs(currentAngle - 180) <= 5.5 ? "text-emerald-300 animate-pulse" : "text-amber-300"
              }`}
            >
              {currentAngle}°
            </span>
          </div>

          {/* Time Left */}
          <div className="flex items-center gap-1 bg-slate-800/80 px-2 py-1 rounded-md border border-slate-700">
            <span className="text-[10px] text-slate-400 font-bold">시간:</span>
            <span className={`text-xs font-black ${timeLeft <= 10 ? "text-rose-400" : "text-emerald-300"}`}>
              {timeLeft}s
            </span>
          </div>

          {/* Mute */}
          <button
            onClick={toggleSound}
            className="p-1 text-slate-400 hover:text-white transition-colors"
          >
            {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Main Canvas Viewport (100% Flex, responsive fit) */}
      <div ref={mountRef} className="relative flex-1 w-full min-h-0 overflow-hidden bg-slate-900">
        <canvas ref={canvasRef} className="absolute inset-0 block w-full h-full" />

        {/* Live Dynamic Guidance Banner */}
        {gameState === "PLAYING" && (
          <div className="absolute top-3 left-1/2 -translate-x-1/2 pointer-events-none z-10 animate-in fade-in">
            <div
              className={`px-3.5 py-1 rounded-full text-xs font-black shadow-lg border backdrop-blur-md ${
                Math.abs(currentAngle - 180) <= 5.5
                  ? "bg-emerald-950/90 border-emerald-500 text-emerald-300 animate-pulse"
                  : "bg-slate-900/90 border-slate-700 text-slate-200"
              }`}
            >
              {guidanceMsg}
            </div>
          </div>
        )}

        {/* READY Overlay */}
        {gameState === "READY" && (
          <div className="absolute inset-0 bg-slate-950/90 backdrop-blur-sm flex flex-col items-center justify-center p-4 sm:p-5 text-center z-20 overflow-y-auto">
            <GameIntroBackdrop gameId="turnover" />

            <div className="relative z-10 flex flex-col items-center w-full max-w-[500px]">
              <GameIntroBanner
                gameId="turnover"
                title="900T 메가블록 공중 턴오버"
                subtitle="블록을 180° 뒤집은 뒤 바닥 반목에 안전하게 내려놓으세요."
                icon={<ArrowLeftRight className="w-3.5 h-3.5" />}
              />

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 w-full mb-4 text-left">
                <div className="bg-slate-900/85 backdrop-blur-md border border-white/10 rounded-xl p-2.5 shadow-lg">
                  <div className="text-[11px] font-black text-cyan-400 mb-0.5">Q/A (주권) · W/S (보권)</div>
                  <div className="text-xs font-bold text-white">높이 차로 180° 회전</div>
                  <div className="text-[11px] text-slate-300 mt-0.5">주권 올리고 보권 내리면 회전</div>
                </div>
                <div className="bg-slate-900/85 backdrop-blur-md border border-white/10 rounded-xl p-2.5 shadow-lg">
                  <div className="text-[11px] font-black text-rose-400 mb-0.5">와이어 하중 주의</div>
                  <div className="text-xs font-bold text-white">820T 초과 금지</div>
                  <div className="text-[11px] text-slate-300 mt-0.5">급격히 돌리면 케이블 과부하</div>
                </div>
                <div className="bg-slate-900/85 backdrop-blur-md border border-white/10 rounded-xl p-2.5 shadow-lg">
                  <div className="text-[11px] font-black text-emerald-400 mb-0.5">Space (동시 하강)</div>
                  <div className="text-xs font-bold text-white">180° 도달 후 안착</div>
                  <div className="text-[11px] text-slate-300 mt-0.5">녹색 구역에 닿으면 즉시 완료</div>
                </div>
              </div>

              <button
                onClick={startGame}
                className="px-7 py-2.5 bg-orange-600 hover:bg-orange-500 active:scale-95 text-white font-black text-sm rounded-xl shadow-lg shadow-orange-600/30 transition-all flex items-center gap-2 cursor-pointer"
              >
                <Play className="w-4 h-4 fill-white" />
                턴오버 시작
              </button>
            </div>
          </div>
        )}

        {/* SUCCESS Overlay */}
        {gameState === "SUCCESS" && (
          <div className="absolute inset-0 bg-slate-950/85 backdrop-blur-md flex flex-col items-center justify-center p-4 text-center z-20 animate-in fade-in zoom-in-95">
            <div className="w-14 h-14 rounded-2xl bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center mb-2 text-emerald-400">
              <ShieldCheck className="w-8 h-8" />
            </div>
            <h3 className="text-lg sm:text-xl font-black text-white mb-1">
              180.0° 턴오버 정밀 안착 대성공!
            </h3>
            <div className="text-2xl sm:text-3xl font-black text-amber-300 mb-2">
              최종 점수: {score.toLocaleString()}점
            </div>
            <p className="text-xs text-slate-300 max-w-sm mb-5">
              180° 무충격 반전 및 완벽한 케이블 텐션 분산 안착 성공! 월간 랭킹에 최고 기록이 등록되었습니다.
            </p>

            <button
              onClick={startGame}
              className="px-6 py-2.5 bg-orange-600 hover:bg-orange-500 active:scale-95 text-white font-black text-sm rounded-xl shadow-lg shadow-orange-600/30 transition-all flex items-center gap-2 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              다시 도전하기
            </button>
          </div>
        )}

        {/* GAMEOVER Overlay */}
        {gameState === "GAMEOVER" && (
          <div className="absolute inset-0 bg-slate-950/85 backdrop-blur-md flex flex-col items-center justify-center p-4 text-center z-20 animate-in fade-in zoom-in-95">
            <div className="w-14 h-14 rounded-2xl bg-rose-500/20 border border-rose-500/30 flex items-center justify-center mb-2 text-rose-400">
              <AlertTriangle className="w-8 h-8" />
            </div>
            <h3 className="text-lg sm:text-xl font-black text-white mb-1">
              작전 시간 초과 / 와이어 과부하
            </h3>
            <div className="text-xl sm:text-2xl font-black text-amber-300 mb-2">
              기록 점수: {score.toLocaleString()}점
            </div>
            <p className="text-xs text-slate-300 max-w-sm mb-5">
              주권과 보권의 고도차를 유지하여 180°까지 회전시킨 후, 수평을 맞추어 도크 바닥으로 하강시키세요.
            </p>

            <button
              onClick={startGame}
              className="px-6 py-2.5 bg-orange-600 hover:bg-orange-500 active:scale-95 text-white font-black text-sm rounded-xl shadow-lg shadow-orange-600/30 transition-all flex items-center gap-2 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              재도전하기
            </button>
          </div>
        )}
      </div>

      {/* On-screen Dual Hoist Control Panel */}
      <div className="flex flex-wrap items-center justify-between px-3 py-2 bg-slate-900 border-t border-slate-800 shrink-0 z-10 gap-2">
        {/* Hoist 1 Controls */}
        <div className="flex items-center gap-1.5">
          <span className="text-[11px] font-black text-cyan-400 mr-1 hidden sm:inline">
            주권 (H1)
          </span>
          <button
            onPointerDown={() => (controlRef.current.h1Up = true)}
            onPointerUp={() => (controlRef.current.h1Up = false)}
            onPointerLeave={() => (controlRef.current.h1Up = false)}
            className="w-11 h-9 bg-slate-800 active:bg-cyan-600 hover:bg-slate-750 border border-slate-700 rounded-lg flex items-center justify-center text-cyan-300 active:scale-95 transition-transform"
            title="주권 상승 (Q)"
          >
            <ArrowUp className="w-4 h-4" />
          </button>
          <button
            onPointerDown={() => (controlRef.current.h1Down = true)}
            onPointerUp={() => (controlRef.current.h1Down = false)}
            onPointerLeave={() => (controlRef.current.h1Down = false)}
            className="w-11 h-9 bg-slate-800 active:bg-cyan-600 hover:bg-slate-750 border border-slate-700 rounded-lg flex items-center justify-center text-cyan-300 active:scale-95 transition-transform"
            title="주권 하강 (A)"
          >
            <ArrowDown className="w-4 h-4" />
          </button>
        </div>

        {/* Center: Dual Hoist Lowering Button for Touchdown */}
        <button
          onPointerDown={() => (controlRef.current.dualDown = true)}
          onPointerUp={() => (controlRef.current.dualDown = false)}
          onPointerLeave={() => (controlRef.current.dualDown = false)}
          className={`px-3.5 h-9 rounded-lg border flex items-center gap-1.5 text-xs font-black transition-all active:scale-95 cursor-pointer ${
            Math.abs(currentAngle - 180) <= 5.5
              ? "bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-400 shadow-lg shadow-emerald-600/30 animate-pulse"
              : "bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-750"
          }`}
          title="양쪽 호이스트 동시 하강 (Spacebar)"
        >
          <ChevronsDown className="w-4 h-4" />
          <span>도크 안착 하강 [Space]</span>
        </button>

        {/* Hoist 2 Controls */}
        <div className="flex items-center gap-1.5">
          <span className="text-[11px] font-black text-orange-400 mr-1 hidden sm:inline">
            보권 (H2)
          </span>
          <button
            onPointerDown={() => (controlRef.current.h2Up = true)}
            onPointerUp={() => (controlRef.current.h2Up = false)}
            onPointerLeave={() => (controlRef.current.h2Up = false)}
            className="w-11 h-9 bg-slate-800 active:bg-orange-600 hover:bg-slate-750 border border-slate-700 rounded-lg flex items-center justify-center text-orange-300 active:scale-95 transition-transform"
            title="보권 상승 (W)"
          >
            <ArrowUp className="w-4 h-4" />
          </button>
          <button
            onPointerDown={() => (controlRef.current.h2Down = true)}
            onPointerUp={() => (controlRef.current.h2Down = false)}
            onPointerLeave={() => (controlRef.current.h2Down = false)}
            className="w-11 h-9 bg-slate-800 active:bg-orange-600 hover:bg-slate-750 border border-slate-700 rounded-lg flex items-center justify-center text-orange-300 active:scale-95 transition-transform"
            title="보권 하강 (S)"
          >
            <ArrowDown className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
