import React, { useEffect, useRef, useState, useCallback } from "react";
import { GameIntroBackdrop, GameIntroBanner } from "./GameIntroVisuals";
import {
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
  Compass,
  ShieldAlert,
  Award,
  ArrowUp,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  Anchor,
  Ship,
  Sliders,
  CheckCircle2,
} from "lucide-react";
import confetti from "canvas-confetti";
import { gameAudio } from "../../lib/gameSounds";
import { getGameCanvasFont } from "../../lib/gameFonts";
import { CanvasFXManager, setupHiDPICanvas } from "../../lib/gameEffects";
import {
  drawAtmosphericOverlay,
  drawDetailedShipTopDown,
  drawDetailedTugboat,
  drawOceanSurface,
  getConcretePattern,
} from "../../lib/gameGraphics";

interface TugboatPilotGameProps {
  onFinish: (score: number) => void;
}

type ActiveTugId = "BOW" | "STERN";

interface Tugboat {
  id: ActiveTugId;
  name: string;
  x: number;
  y: number;
  angle: number; // visual heading in radians (-PI/2 = UP)
  vx: number;
  vy: number;
  w: number;
  h: number;
  color: string;
  badgeColor: string;
  tension: number;
}

export default function TugboatPilotGame({ onFinish }: TugboatPilotGameProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fxRef = useRef<CanvasFXManager>(new CanvasFXManager());

  const [gameState, setGameState] = useState<"READY" | "PLAYING" | "GAMEOVER" | "SUCCESS">("READY");
  const [score, setScore] = useState(0);
  const [timeLeft, setTimeLeft] = useState(75);
  const [shipDamage, setShipDamage] = useState(0);
  const [approachSpeedKts, setApproachSpeedKts] = useState(0.3);
  const [failReason, setFailReason] = useState("");
  const [isMuted, setIsMuted] = useState(gameAudio.getMuted());
  const [distToDock, setDistToDock] = useState(120);
  const [shipAngleDeg, setShipAngleDeg] = useState(0);

  const [activeTug, setActiveTug] = useState<ActiveTugId>("BOW");
  const [bowTensionDisplay, setBowTensionDisplay] = useState(0);
  const [sternTensionDisplay, setSternTensionDisplay] = useState(0);

  const keysRef = useRef({
    up: false,
    down: false,
    left: false,
    right: false,
    boost: false,
  });

  const activeTugRef = useRef<ActiveTugId>("BOW");

  const stateRef = useRef({
    isPlaying: false,
    score: 0,
    timeLeft: 75,
    shipDamage: 0,
    damageCooldown: 0,
    logicalW: 800,
    logicalH: 500,
    dpr: 1,
    dockGateY: 88,
    activeTugInputCount: 0,
    crossCurrentX: 6.5,
    tugBow: {
      id: "BOW" as ActiveTugId,
      name: "1호",
      x: 400,
      y: 240,
      angle: -Math.PI / 2,
      vx: 0,
      vy: 0,
      w: 22,
      h: 40,
      color: "#ea580c",
      badgeColor: "#f97316",
      tension: 0,
    },
    tugStern: {
      id: "STERN" as ActiveTugId,
      name: "2호",
      x: 400,
      y: 440,
      angle: Math.PI / 2,
      vx: 0,
      vy: 0,
      w: 22,
      h: 40,
      color: "#0284c7",
      badgeColor: "#38bdf8",
      tension: 0,
    },
    ship: {
      x: 400,
      y: 340,
      angle: 0.05,
      vx: 0.04,
      vy: -0.18,
      angularVelocity: 0,
      w: 50,
      h: 156,
    },
    wakeParticles: [] as Array<{
      x: number;
      y: number;
      vx: number;
      vy: number;
      radius: number;
      life: number;
      color: string;
    }>,
    lastTime: performance.now(),
  });

  const toggleSound = (e: React.MouseEvent) => {
    e.stopPropagation();
    const muted = gameAudio.toggleMute();
    setIsMuted(muted);
  };

  const switchActiveTug = useCallback((tug: ActiveTugId) => {
    setActiveTug(tug);
    activeTugRef.current = tug;
    keysRef.current = { up: false, down: false, left: false, right: false, boost: false };
    gameAudio.playClick();
  }, []);

  const triggerGameOver = useCallback(
    (reason: string) => {
      const s = stateRef.current;
      if (!s.isPlaying) return;
      s.isPlaying = false;
      setFailReason(reason);
      setScore(s.score);
      setGameState("GAMEOVER");
      gameAudio.playFailure();
      onFinish(s.score);
    },
    [onFinish]
  );

  const triggerSuccess = useCallback(
    (bonus: number) => {
      const s = stateRef.current;
      if (!s.isPlaying) return;
      s.isPlaying = false;
      s.score += bonus;
      setScore(s.score);
      setGameState("SUCCESS");
      gameAudio.playVictory();
      gameAudio.playShipHorn();
      confetti({ particleCount: 100, spread: 85, origin: { y: 0.6 } });
      onFinish(s.score);
    },
    [onFinish]
  );

  const initPositions = useCallback(() => {
    const s = stateRef.current;
    const w = s.logicalW;
    const h = s.logicalH;
    const midX = w / 2;

    // Scale vessel neatly so BOTH bow & stern tugboats are 100% visible inside viewport
    const shipH = Math.max(118, Math.min(164, Math.round(h * 0.32)));
    const shipW = Math.round(shipH * 0.31);
    s.ship.w = shipW;
    s.ship.h = shipH;
    s.dockGateY = Math.max(76, Math.round(h * 0.17));

    // Place ship comfortably in lower-middle fairway with full visibility of stern tug
    s.ship.x = midX + 18;
    s.ship.y = Math.min(h - shipH / 2 - 64, Math.max(s.dockGateY + shipH / 2 + 95, h * 0.66));
    s.ship.angle = 0.06; // ~3.4 deg
    s.ship.vx = 0.04;
    s.ship.vy = -0.16;
    s.ship.angularVelocity = 0;

    const restLen = 46;
    const sinA = Math.sin(s.ship.angle);
    const cosA = Math.cos(s.ship.angle);
    const bowAttachX = s.ship.x + sinA * (shipH / 2 - 6);
    const bowAttachY = s.ship.y - cosA * (shipH / 2 - 6);
    const sternAttachX = s.ship.x - sinA * (shipH / 2 - 6);
    const sternAttachY = s.ship.y + cosA * (shipH / 2 - 6);

    s.tugBow.x = bowAttachX;
    s.tugBow.y = bowAttachY - restLen;
    s.tugBow.angle = -Math.PI / 2;
    s.tugBow.vx = 0;
    s.tugBow.vy = 0;
    s.tugBow.tension = 0;

    s.tugStern.x = sternAttachX;
    s.tugStern.y = Math.min(h - 22, sternAttachY + restLen);
    s.tugStern.angle = Math.PI / 2;
    s.tugStern.vx = 0;
    s.tugStern.vy = 0;
    s.tugStern.tension = 0;
  }, []);

  const startGame = () => {
    const s = stateRef.current;
    fxRef.current.reset();
    s.score = 0;
    s.timeLeft = 75;
    s.shipDamage = 0;
    s.damageCooldown = 0;
    s.activeTugInputCount = 0;
    s.wakeParticles = [];
    keysRef.current = { up: false, down: false, left: false, right: false, boost: false };

    initPositions();

    s.isPlaying = true;
    s.lastTime = performance.now();

    setActiveTug("BOW");
    activeTugRef.current = "BOW";
    setScore(0);
    setTimeLeft(75);
    setShipDamage(0);
    setApproachSpeedKts(0.2);
    setBowTensionDisplay(0);
    setSternTensionDisplay(0);
    setFailReason("");
    setGameState("PLAYING");

    gameAudio.playStart();
  };

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!stateRef.current.isPlaying) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const clickY = e.clientY - rect.top;

    const s = stateRef.current;
    const distBow = Math.hypot(clickX - s.tugBow.x, clickY - s.tugBow.y);
    const distStern = Math.hypot(clickX - s.tugStern.x, clickY - s.tugStern.y);

    if (distBow <= 44 && distBow <= distStern) {
      switchActiveTug("BOW");
    } else if (distStern <= 44) {
      switchActiveTug("STERN");
    }
  };

  // Keyboard Controls
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!stateRef.current.isPlaying) return;
      if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space", " ", "Tab"].includes(e.key)) {
        e.preventDefault();
      }
      if (e.key === "Tab") {
        switchActiveTug(activeTugRef.current === "BOW" ? "STERN" : "BOW");
        return;
      }
      if (e.key === "1") {
        switchActiveTug("BOW");
        return;
      }
      if (e.key === "2") {
        switchActiveTug("STERN");
        return;
      }

      const k = keysRef.current;
      if (e.key === "w" || e.key === "W" || e.key === "ArrowUp") {
        k.up = true;
        stateRef.current.activeTugInputCount++;
      }
      if (e.key === "s" || e.key === "S" || e.key === "ArrowDown") {
        k.down = true;
        stateRef.current.activeTugInputCount++;
      }
      if (e.key === "a" || e.key === "A" || e.key === "ArrowLeft") {
        k.left = true;
        stateRef.current.activeTugInputCount++;
      }
      if (e.key === "d" || e.key === "D" || e.key === "ArrowRight") {
        k.right = true;
        stateRef.current.activeTugInputCount++;
      }
      if (e.key === " " || e.code === "Space") {
        k.boost = true;
        stateRef.current.activeTugInputCount++;
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const k = keysRef.current;
      if (e.key === "w" || e.key === "W" || e.key === "ArrowUp") k.up = false;
      if (e.key === "s" || e.key === "S" || e.key === "ArrowDown") k.down = false;
      if (e.key === "a" || e.key === "A" || e.key === "ArrowLeft") k.left = false;
      if (e.key === "d" || e.key === "D" || e.key === "ArrowRight") k.right = false;
      if (e.key === " " || e.code === "Space") k.boost = false;
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [switchActiveTug]);

  // Persistent Main Render & Dual-Tug ASD Physics Loop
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
      stateRef.current.logicalW = w;
      stateRef.current.logicalH = h;
      stateRef.current.dpr = dpr;
      if (!stateRef.current.isPlaying) {
        initPositions();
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

      const { logicalW: w, logicalH: h, dpr } = s;
      const k = keysRef.current;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const quayW = Math.max(76, Math.min(120, Math.round(w * 0.14)));
      const midX = w / 2;

      if (s.isPlaying && dt > 0) {
        s.timeLeft -= dt;
        if (s.damageCooldown > 0) s.damageCooldown = Math.max(0, s.damageCooldown - dt);

        if (s.timeLeft <= 0) {
          setTimeLeft(0);
          triggerGameOver("제한 시간 초과! 안전 시간 내에 도크 접안을 완료하지 못했습니다.");
        }

        // ------------------ DIRECT 360° ASD TUGBOAT CONTROL ------------------
        // Strictly moves ONLY the currently selected tugboat directly in pressed screen direction!
        const active = activeTugRef.current;

        const updateTug = (tug: Tugboat, isControlled: boolean, defaultBoostY: number) => {
          let dirX = 0;
          let dirY = 0;
          let boosting = false;

          if (isControlled) {
            if (k.left) dirX -= 1;
            if (k.right) dirX += 1;
            if (k.up) dirY -= 1;
            if (k.down) dirY += 1;
            boosting = k.boost;
            // If player holds ONLY Space (Boost), pull naturally away from ship (Bow pulls UP, Stern brakes DOWN)
            if (boosting && dirX === 0 && dirY === 0) {
              dirY = defaultBoostY;
            }
          }

          const mag = Math.hypot(dirX, dirY);
          const maxSpeed = boosting ? 135 : 92;
          const targetVx = mag > 0 ? (dirX / mag) * maxSpeed : 0;
          const targetVy = mag > 0 ? (dirY / mag) * maxSpeed : 0;

          tug.vx += (targetVx - tug.vx) * Math.min(1, 7.5 * dt);
          tug.vy += (targetVy - tug.vy) * Math.min(1, 7.5 * dt);
          tug.x += tug.vx * dt;
          tug.y += tug.vy * dt;

          // Smoothly rotate tug hull toward thrust direction
          if (mag > 0) {
            const desiredAngle = Math.atan2(dirY, dirX);
            let diff = desiredAngle - tug.angle;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            tug.angle += diff * Math.min(1, 10 * dt);
          }

          // Keep tug inside harbor water bounds
          tug.x = Math.max(quayW + 14, Math.min(w - quayW - 14, tug.x));
          tug.y = Math.max(24, Math.min(h - 18, tug.y));

          // Emit prop wash wake particles when actively thrusting
          const spd = Math.hypot(tug.vx, tug.vy);
          if (spd > 16 && s.wakeParticles.length < 110) {
            const fxDir = Math.cos(tug.angle);
            const fyDir = Math.sin(tug.angle);
            s.wakeParticles.push({
              x: tug.x - fxDir * 16 + (Math.random() - 0.5) * 5,
              y: tug.y - fyDir * 16 + (Math.random() - 0.5) * 5,
              vx: -fxDir * 32 + (Math.random() - 0.5) * 14,
              vy: -fyDir * 32 + (Math.random() - 0.5) * 14,
              radius: 2 + Math.random() * 2.5,
              life: 0.5,
              color: boosting ? "rgba(254, 240, 138, 0.8)" : "rgba(224, 242, 254, 0.72)",
            });
          }
        };

        updateTug(s.tugBow, active === "BOW", -1);
        updateTug(s.tugStern, active === "STERN", 1);

        // ------------------ SHIP 3-DOF PHYSICS & HAWSER TENSION ------------------
        const shipHalfH = s.ship.h / 2;
        const shipHalfW = s.ship.w / 2;
        const sinShip = Math.sin(s.ship.angle);
        const cosShip = Math.cos(s.ship.angle);

        const bowBittsX = s.ship.x + sinShip * (shipHalfH - 6);
        const bowBittsY = s.ship.y - cosShip * (shipHalfH - 6);
        const sternBittsX = s.ship.x - sinShip * (shipHalfH - 6);
        const sternBittsY = s.ship.y + cosShip * (shipHalfH - 6);

        const restLen = 48;
        const maxStretch = 68;

        const computeHawser = (tug: Tugboat, bittsX: number, bittsY: number) => {
          const dx = tug.x - bittsX;
          const dy = tug.y - bittsY;
          const dist = Math.hypot(dx, dy);
          if (dist <= restLen || dist < 0.001) {
            tug.tension = 0;
            return { fx: 0, fy: 0 };
          }
          const stretch = Math.min(maxStretch, dist - restLen);
          const ux = dx / dist;
          const uy = dy / dist;

          // Pull along towline + active tug thrust along towline
          const thrustAlong = Math.max(0, tug.vx * ux + tug.vy * uy) * 0.35;
          const tensionTons = Math.min(120, Math.round(stretch * 1.45 + thrustAlong));
          tug.tension = tensionTons;

          const forceMag = tensionTons * 0.055;
          // Tether constraint so tug doesn't fly wildly far away from the vessel
          if (dist > restLen + maxStretch) {
            tug.x = bittsX + ux * (restLen + maxStretch);
            tug.y = bittsY + uy * (restLen + maxStretch);
          } else {
            tug.x -= ux * stretch * dt * 0.45;
            tug.y -= uy * stretch * dt * 0.45;
          }
          return { fx: ux * forceMag, fy: uy * forceMag };
        };

        const bowF = computeHawser(s.tugBow, bowBittsX, bowBittsY);
        const sternF = computeHawser(s.tugStern, sternBittsX, sternBittsY);

        // Gentle harbor cross-current pushing slightly right
        const currentForceX = s.crossCurrentX * 0.014;

        s.ship.vx += (bowF.fx + sternF.fx + currentForceX) * dt * 0.72;
        s.ship.vy += (bowF.fy + sternF.fy) * dt * 0.65;

        // Rotational Torque (r x F):
        // Bow vector is (+sinShip, -cosShip); perpendicular right-push rotates clockwise (+angle)
        const bowRightPush = cosShip * bowF.fx + sinShip * bowF.fy;
        const sternRightPush = cosShip * sternF.fx + sinShip * sternF.fy;
        const torque = (bowRightPush - sternRightPush) * 0.0011;
        s.ship.angularVelocity += torque * dt * 16;

        // Hydrodynamic drag (frame-rate independent)
        s.ship.vx *= Math.pow(0.975, dt * 60);
        s.ship.vy *= Math.pow(0.985, dt * 60);
        s.ship.angularVelocity *= Math.pow(0.945, dt * 60);

        s.ship.x += s.ship.vx * dt * 20;
        s.ship.y += s.ship.vy * dt * 20;
        s.ship.angle += s.ship.angularVelocity * dt * 16;

        // Prevent ship from drifting backwards off the bottom of the screen
        if (s.ship.y > h - shipHalfH - 26) {
          s.ship.y = h - shipHalfH - 26;
          if (s.ship.vy > 0) s.ship.vy = 0;
        }

        const speedKts = +Math.abs(s.ship.vy * 1.4).toFixed(1);
        const angleDeg = +((s.ship.angle * 180) / Math.PI).toFixed(1);
        const curBowY = s.ship.y - cosShip * shipHalfH;
        const distanceM = Math.max(0, Math.round((curBowY - s.dockGateY) * 0.75));
        const deviationX = s.ship.x - midX;

        if (Math.abs(deviationX) < 32 && Math.abs(angleDeg) < 7) {
          s.score += Math.round(dt * 140);
        }

        // Quay Wall Collisions (with cooldown so damage doesn't drain 100% in 0.1s)
        const shipLeft = s.ship.x - shipHalfW;
        const shipRight = s.ship.x + shipHalfW;
        if (shipLeft < quayW || shipRight > w - quayW) {
          s.ship.x = Math.max(quayW + shipHalfW + 2, Math.min(w - quayW - shipHalfW - 2, s.ship.x));
          s.ship.vx *= -0.35;

          if (s.damageCooldown <= 0) {
            s.damageCooldown = 0.7;
            s.shipDamage = Math.min(100, s.shipDamage + 25);
            setShipDamage(s.shipDamage);
            fx.triggerShake(7, 0.2);
            fx.triggerFlash("#ef4444", 0.25);
            fx.addPopup(s.ship.x, s.ship.y, "안벽 접촉! -25%", "#f87171");
            gameAudio.playHit();

            if (s.shipDamage >= 100) {
              triggerGameOver("안벽 충돌 누적으로 선체가 손상되었습니다.");
            }
          }
        }

        // Dock Gate Arrival Check
        if (curBowY <= s.dockGateY + 12) {
          if (speedKts > 1.15) {
            triggerGameOver(`진입 과속 (${speedKts} kts)! 선미 2호로 [↓] 당겨 1.1 kts 이하로 감속하세요.`);
          } else if (Math.abs(deviationX) > 40) {
            triggerGameOver("도크 중앙선 이탈! 선수 1호로 중앙 녹색 레인에 맞춰 진입하세요.");
          } else if (Math.abs(angleDeg) > 8.5) {
            triggerGameOver(`선체 각도 불량 (${angleDeg}°)! ±8° 이내로 수평 정렬 후 진입하세요.`);
          } else {
            const alignBonus = Math.max(0, Math.round(2800 - Math.abs(deviationX) * 40));
            const angleBonus = Math.max(0, Math.round(2200 - Math.abs(angleDeg) * 200));
            const dmgBonus = (100 - s.shipDamage) * 35;
            const timeBonus = Math.round(s.timeLeft * 55);
            triggerSuccess(4500 + alignBonus + angleBonus + dmgBonus + timeBonus);
          }
        }

        // Throttled HUD Sync (~12fps)
        if (now - lastHudSync > 85) {
          lastHudSync = now;
          setTimeLeft(Math.max(0, Math.ceil(s.timeLeft)));
          setBowTensionDisplay(s.tugBow.tension);
          setSternTensionDisplay(s.tugStern.tension);
          setApproachSpeedKts(speedKts);
          setShipAngleDeg(angleDeg);
          setDistToDock(distanceM);
          setScore(s.score);
        }
      }

      // Update wake particles
      for (let i = s.wakeParticles.length - 1; i >= 0; i--) {
        const p = s.wakeParticles[i];
        p.x += p.vx * rawDt;
        p.y += p.vy * rawDt;
        p.radius += rawDt * 4.5;
        p.life -= rawDt * 1.9;
        if (p.life <= 0) s.wakeParticles.splice(i, 1);
      }

      // ----------------- RENDER SCENE -----------------
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const shake = fx.getShakeOffset();
      ctx.translate(shake.x, shake.y);

      // Harbor Basin Layered Water with Caustics & Swell Reflections
      drawOceanSurface(ctx, w, h, now * 0.001, {
        scrollX: now * 0.015,
        style: "harbor",
        waveAmp: 0.75,
      });

      // Gentle animated harbor cross-current flow chevrons
      ctx.strokeStyle = "rgba(186, 230, 253, 0.16)";
      ctx.lineWidth = 1.6;
      ctx.lineCap = "round";
      const driftShift = (now * 0.025) % 90;
      for (let cy = s.dockGateY + 45; cy < h - 20; cy += 70) {
        const ax = midX - 90 + driftShift;
        ctx.beginPath();
        ctx.moveTo(ax, cy);
        ctx.lineTo(ax + 38, cy);
        ctx.lineTo(ax + 31, cy - 4.5);
        ctx.moveTo(ax + 38, cy);
        ctx.lineTo(ax + 31, cy + 4.5);
        ctx.stroke();
      }

      // Textured Concrete Harbor Quays with Crane Rails, Fenders & Bollards
      const concretePat = getConcretePattern(ctx, "dark");
      ctx.fillStyle = concretePat || "#1e293b";
      ctx.fillRect(0, 0, quayW, h);
      ctx.fillRect(w - quayW, 0, quayW, h);

      // Quay edge bevel shadow & steel crane rail tracks
      ctx.fillStyle = "rgba(2, 6, 23, 0.45)";
      ctx.fillRect(quayW, 0, 6, h);
      ctx.fillRect(w - quayW - 6, 0, 6, h);

      ctx.strokeStyle = "rgba(148, 163, 184, 0.45)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(quayW - 14, 0);
      ctx.lineTo(quayW - 14, h);
      ctx.moveTo(w - quayW + 14, 0);
      ctx.lineTo(w - quayW + 14, h);
      ctx.stroke();

      // Rubber dock fenders & yellow mooring bollards along both quays
      for (let y = 26; y < h; y += 44) {
        // Black rubber fender blocks
        ctx.fillStyle = "#09090b";
        ctx.fillRect(quayW - 6, y, 7, 16);
        ctx.fillRect(w - quayW - 1, y, 7, 16);
        ctx.fillStyle = "#f59e0b";
        ctx.fillRect(quayW - 6, y + 3, 2, 10);
        ctx.fillRect(w - quayW + 4, y + 3, 2, 10);

        // Cast-iron bollard cap
        ctx.fillStyle = "#475569";
        ctx.beginPath();
        ctx.arc(quayW - 22, y + 8, 4, 0, Math.PI * 2);
        ctx.arc(w - quayW + 22, y + 8, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#fbbf24";
        ctx.beginPath();
        ctx.arc(quayW - 22, y + 8, 2, 0, Math.PI * 2);
        ctx.arc(w - quayW + 22, y + 8, 2, 0, Math.PI * 2);
        ctx.fill();
      }

      // Target Drydock Slip Basin
      const gateW = Math.min(88, (w - quayW * 2) * 0.28);
      const dockDepth = s.dockGateY;

      const slipGrad = ctx.createLinearGradient(0, 0, 0, dockDepth);
      slipGrad.addColorStop(0, "#021829");
      slipGrad.addColorStop(1, "#062c47");
      ctx.fillStyle = slipGrad;
      ctx.fillRect(midX - gateW, 0, gateW * 2, dockDepth);

      // Stepped concrete drydock walls & headwall caisson
      ctx.fillStyle = concretePat || "#334155";
      ctx.fillRect(midX - gateW - 18, 0, 18, dockDepth);
      ctx.fillRect(midX + gateW, 0, 18, dockDepth);
      ctx.fillRect(midX - gateW - 18, 0, gateW * 2 + 36, 20);
      ctx.strokeStyle = "rgba(226, 232, 240, 0.28)";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(midX - gateW, 20, gateW * 2, dockDepth - 20);

      // Live 3-Condition Dock Readiness
      const curAngleDeg = Math.abs((s.ship.angle * 180) / Math.PI);
      const curSpeedKts = Math.abs(s.ship.vy * 1.4);
      const curDevX = Math.abs(s.ship.x - midX);
      const okAlign = curDevX <= 40;
      const okAngle = curAngleDeg <= 8.5;
      const okSpeed = curSpeedKts <= 1.15;
      const allReady = okAlign && okAngle && okSpeed;

      // Glowing target silhouette
      const glowAlpha = 0.25 + Math.sin(now * 0.005) * 0.1;
      ctx.fillStyle = allReady ? `rgba(16, 185, 129, ${glowAlpha + 0.1})` : `rgba(245, 158, 11, ${glowAlpha})`;
      ctx.beginPath();
      ctx.moveTo(midX, dockDepth - 4);
      ctx.lineTo(midX + 24, dockDepth - 28);
      ctx.lineTo(midX + 24, 22);
      ctx.lineTo(midX - 24, 22);
      ctx.lineTo(midX - 24, dockDepth - 28);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = allReady ? "#34d399" : "#fbbf24";
      ctx.lineWidth = 2;
      ctx.setLineDash([7, 4]);
      ctx.stroke();
      ctx.setLineDash([]);

      // Live 3-Check Badges right on the Dock Header
      const checks = [
        { label: okAlign ? "✓ 중앙" : "✕ 중앙", ok: okAlign },
        { label: okAngle ? "✓ 각도" : "✕ 각도", ok: okAngle },
        { label: okSpeed ? "✓ 감속" : "✕ 과속", ok: okSpeed },
      ];
      checks.forEach((chk, idx) => {
        const bx = midX - 82 + idx * 82;
        const by = 28;
        ctx.fillStyle = chk.ok ? "rgba(6, 78, 59, 0.9)" : "rgba(127, 29, 29, 0.9)";
        ctx.fillRect(bx - 34, by, 68, 19);
        ctx.strokeStyle = chk.ok ? "#34d399" : "#f87171";
        ctx.lineWidth = 1.2;
        ctx.strokeRect(bx - 34, by, 68, 19);
        ctx.fillStyle = chk.ok ? "#a7f3d0" : "#fecaca";
        ctx.font = getGameCanvasFont(10, "bold");
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(chk.label, bx, by + 10);
      });

      // Fairway Guide Corridor
      ctx.fillStyle = okAlign ? "rgba(16, 185, 129, 0.08)" : "rgba(245, 158, 11, 0.05)";
      ctx.fillRect(midX - 40, dockDepth, 80, h - dockDepth);
      ctx.strokeStyle = okAlign ? "rgba(16, 185, 129, 0.45)" : "rgba(245, 158, 11, 0.35)";
      ctx.lineWidth = 1.5;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.moveTo(midX, dockDepth);
      ctx.lineTo(midX, h);
      ctx.stroke();
      ctx.setLineDash([]);

      // Wake Particles
      for (const p of s.wakeParticles) {
        ctx.fillStyle = p.color;
        ctx.globalAlpha = Math.max(0, p.life * 1.6);
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.max(1, p.radius), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Render High-Detail HD Hyundai Samho VLCC Supertanker
      ctx.save();
      ctx.translate(s.ship.x, s.ship.y);
      ctx.rotate(s.ship.angle);

      drawDetailedShipTopDown(ctx, {
        length: s.ship.h,
        beam: s.ship.w,
        type: "vlcc",
        hullColor: "#2e1024",
        deckColor: "#7c2d12",
        time: now * 0.001,
        speedRatio: Math.min(0.85, Math.hypot(s.ship.vx, s.ship.vy) * 0.35 + 0.08),
      });

      // Bow & Stern Glowing Tow-Line Fairlead Bitts
      ctx.fillStyle = "#fb923c";
      ctx.beginPath();
      ctx.arc(0, -s.ship.h / 2 + 8, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#fff7ed";
      ctx.lineWidth = 1.4;
      ctx.stroke();

      ctx.fillStyle = "#38bdf8";
      ctx.beginPath();
      ctx.arc(0, s.ship.h / 2 - 8, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#e0f2fe";
      ctx.lineWidth = 1.4;
      ctx.stroke();

      ctx.restore();

      // Braided Marine Towlines (Hawsers) with Tension Glow
      const bowWorldX = s.ship.x + Math.sin(s.ship.angle) * (s.ship.h / 2 - 6);
      const bowWorldY = s.ship.y - Math.cos(s.ship.angle) * (s.ship.h / 2 - 6);
      const sternWorldX = s.ship.x - Math.sin(s.ship.angle) * (s.ship.h / 2 - 6);
      const sternWorldY = s.ship.y + Math.cos(s.ship.angle) * (s.ship.h / 2 - 6);

      const drawHawser = (x1: number, y1: number, x2: number, y2: number, tension: number) => {
        const col = tension > 85 ? "#ef4444" : tension > 45 ? "#fbbf24" : "#34d399";
        ctx.save();
        ctx.lineCap = "round";
        const drawCurve = () => {
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          if (tension < 12) {
            ctx.quadraticCurveTo((x1 + x2) / 2, (y1 + y2) / 2 + 7, x2, y2);
          } else {
            ctx.lineTo(x2, y2);
          }
        };
        // Shadow & outer tension halo
        if (tension > 65) {
          ctx.globalCompositeOperation = "lighter";
          ctx.strokeStyle = tension > 85 ? "rgba(239, 68, 68, 0.45)" : "rgba(251, 191, 36, 0.25)";
          ctx.lineWidth = 8;
          drawCurve();
          ctx.stroke();
          ctx.globalCompositeOperation = "source-over";
        }
        ctx.strokeStyle = "#0f172a";
        ctx.lineWidth = Math.max(4, 3.8 + tension / 45);
        drawCurve();
        ctx.stroke();

        ctx.strokeStyle = col;
        ctx.lineWidth = Math.max(2, 2 + tension / 50);
        drawCurve();
        ctx.stroke();
        ctx.restore();
      };

      drawHawser(s.tugBow.x, s.tugBow.y, bowWorldX, bowWorldY, s.tugBow.tension);
      drawHawser(s.tugStern.x, s.tugStern.y, sternWorldX, sternWorldY, s.tugStern.tension);

      // Render Detailed Harbour Azimuth Tugboats
      const renderTug = (tug: Tugboat, isSelected: boolean) => {
        ctx.save();
        ctx.translate(tug.x, tug.y);

        if (isSelected) {
          ctx.strokeStyle = "#facc15";
          ctx.lineWidth = 2.2;
          ctx.setLineDash([5, 3]);
          ctx.beginPath();
          ctx.arc(0, 0, 29 + Math.sin(now * 0.009) * 2.5, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);

          ctx.fillStyle = "rgba(15, 23, 42, 0.82)";
          ctx.beginPath();
          ctx.roundRect(-42, -45, 84, 17, 5);
          ctx.fill();
          ctx.fillStyle = "#fde047";
          ctx.font = getGameCanvasFont(9.5, "black");
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(`▼ ${tug.name} 조종중`, 0, -36.5);
        }

        ctx.rotate(tug.angle + Math.PI / 2);

        drawDetailedTugboat(ctx, {
          length: tug.h + 4,
          beam: tug.w + 2,
          accentColor: tug.color,
          thrust: Math.min(1, Math.hypot(tug.vx, tug.vy) * 0.16 + (isSelected ? 0.28 : 0.1)),
          time: now * 0.001,
        });

        // Crisp tug ID marker on cabin roof
        ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
        ctx.fillRect(-10, -5, 20, 11);
        ctx.fillStyle = isSelected ? "#fde047" : "#f8fafc";
        ctx.font = getGameCanvasFont(8, "black");
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(tug.name.replace(/[^0-9]/g, "") || "T", 0, 0.5);

        ctx.restore();
      };

      const currentActive = activeTugRef.current;
      renderTug(s.tugBow, currentActive === "BOW");
      renderTug(s.tugStern, currentActive === "STERN");

      drawAtmosphericOverlay(ctx, w, h, { vignette: 0.25 });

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
  }, [initPositions, triggerGameOver, triggerSuccess]);

  return (
    <div className="w-full h-full flex flex-col bg-slate-950 text-white rounded-xl lg:rounded-2xl overflow-hidden shadow-2xl border border-slate-800 select-none font-hd">
      {/* Compact Top HUD */}
      <div className="flex flex-wrap items-center justify-between px-3 py-2 bg-slate-900 border-b border-slate-800 shrink-0 gap-2">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-sky-500/20 border border-sky-500/30 flex items-center justify-center text-sky-400">
            <Compass className="w-4 h-4" />
          </div>
          <span className="text-xs sm:text-sm font-black text-white">영암호 예인선 파일럿</span>
        </div>

        {/* Independent Tug Selector */}
        <div className="flex items-center gap-1 bg-slate-950 p-1 rounded-xl border border-slate-800">
          <button
            onClick={() => switchActiveTug("BOW")}
            className={`px-2.5 py-1 rounded-lg text-xs font-black transition-all flex items-center gap-1.5 cursor-pointer ${
              activeTug === "BOW"
                ? "bg-amber-600 text-white shadow-sm ring-1 ring-amber-300"
                : "text-slate-400 hover:text-white hover:bg-slate-800"
            }`}
          >
            <span>[1] 선수 1호</span>
            <span className="text-[10px] opacity-80 tabular-nums">{bowTensionDisplay}t</span>
          </button>

          <button
            onClick={() => switchActiveTug("STERN")}
            className={`px-2.5 py-1 rounded-lg text-xs font-black transition-all flex items-center gap-1.5 cursor-pointer ${
              activeTug === "STERN"
                ? "bg-sky-600 text-white shadow-sm ring-1 ring-sky-300"
                : "text-slate-400 hover:text-white hover:bg-slate-800"
            }`}
          >
            <span>[2] 선미 2호</span>
            <span className="text-[10px] opacity-80 tabular-nums">{sternTensionDisplay}t</span>
          </button>
        </div>

        {/* Key Numeric Gauges */}
        <div className="flex items-center gap-1.5 text-xs">
          <div className="bg-slate-800 px-2 py-1 rounded-md border border-slate-700 tabular-nums">
            <span className="text-[10px] text-slate-400 mr-1">거리</span>
            <span className="font-black text-amber-300">{distToDock}m</span>
          </div>
          <div className="hidden sm:block bg-slate-800 px-2 py-1 rounded-md border border-slate-700 tabular-nums">
            <span className="text-[10px] text-slate-400 mr-1">각도</span>
            <span className={`font-black ${Math.abs(shipAngleDeg) <= 8 ? "text-emerald-400" : "text-amber-400"}`}>
              {shipAngleDeg > 0 ? `+${shipAngleDeg}°` : `${shipAngleDeg}°`}
            </span>
          </div>
          <div className="bg-slate-800 px-2 py-1 rounded-md border border-slate-700 tabular-nums">
            <span className="text-[10px] text-slate-400 mr-1">속도</span>
            <span className={`font-black ${approachSpeedKts <= 1.1 ? "text-emerald-400" : "text-rose-400"}`}>
              {approachSpeedKts}kts
            </span>
          </div>
          <div className="bg-slate-800 px-2 py-1 rounded-md border border-slate-700 tabular-nums">
            <span className={`font-black ${timeLeft <= 12 ? "text-rose-400" : "text-cyan-300"}`}>
              {timeLeft}초
            </span>
          </div>
          <div className="bg-sky-950/80 px-2.5 py-1 rounded-md border border-sky-700 flex items-center gap-1">
            <Award className="w-3.5 h-3.5 text-amber-400" />
            <span className="font-black text-amber-300 tabular-nums">{score.toLocaleString()}</span>
          </div>
          <button onClick={toggleSound} className="p-1 text-slate-400 hover:text-white cursor-pointer">
            {isMuted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4 text-emerald-400" />}
          </button>
        </div>
      </div>

      {/* Main Canvas Viewport */}
      <div ref={mountRef} className="relative flex-1 w-full min-h-0 overflow-hidden bg-slate-900">
        <canvas
          ref={canvasRef}
          onClick={handleCanvasClick}
          className="absolute inset-0 block w-full h-full cursor-pointer"
        />

        {/* Crisp 3-Step READY Overlay */}
        {gameState === "READY" && (
          <div className="absolute inset-0 bg-slate-950/90 backdrop-blur-sm flex flex-col items-center justify-center p-4 sm:p-5 text-center z-20 overflow-y-auto">
            <GameIntroBackdrop gameId="tugboat" />

            <div className="relative z-10 flex flex-col items-center w-full max-w-[500px]">
              <GameIntroBanner
                gameId="tugboat"
                title="영암호 예인선 파일럿"
                subtitle="예인선 2대를 번갈아 조종해 대형 선박을 상단 도크에 안전하게 접안하세요."
                icon={<Ship className="w-3.5 h-3.5" />}
              />

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 w-full mb-4 text-left">
                <div className="bg-slate-900/85 backdrop-blur-md border border-white/10 rounded-xl p-2.5 shadow-lg">
                  <div className="text-[11px] font-black text-amber-400 mb-0.5">[1] / [2] / [Tab]</div>
                  <div className="text-xs font-bold text-white">예인선 개별 선택</div>
                  <div className="text-[11px] text-slate-300 mt-0.5">화면 예인선 클릭도 가능</div>
                </div>
                <div className="bg-slate-900/85 backdrop-blur-md border border-white/10 rounded-xl p-2.5 shadow-lg">
                  <div className="text-[11px] font-black text-sky-400 mb-0.5">[↑↓←→] / WASD</div>
                  <div className="text-xs font-bold text-white">누른 방향으로 즉시 견인</div>
                  <div className="text-[11px] text-slate-300 mt-0.5">Space 부스트 강력 견인</div>
                </div>
                <div className="bg-slate-900/85 backdrop-blur-md border border-white/10 rounded-xl p-2.5 shadow-lg">
                  <div className="text-[11px] font-black text-emerald-400 mb-0.5">도크 안착 조건</div>
                  <div className="text-xs font-bold text-white">상단 3개 체크 녹색</div>
                  <div className="text-[11px] text-slate-300 mt-0.5">중앙 · ±8° · 1.1kts 이하</div>
                </div>
              </div>

              <button
                onClick={startGame}
                className="px-7 py-2.5 bg-sky-600 hover:bg-sky-500 active:scale-95 text-white font-black text-sm rounded-xl shadow-lg shadow-sky-600/30 transition-all flex items-center gap-2 cursor-pointer"
              >
                <Play className="w-4 h-4 fill-white" />
                예인 작전 시작
              </button>
            </div>
          </div>
        )}

        {/* SUCCESS Overlay */}
        {gameState === "SUCCESS" && (
          <div className="absolute inset-0 bg-slate-950/88 backdrop-blur-md flex flex-col items-center justify-center p-5 text-center z-20 animate-in fade-in zoom-in-95">
            <div className="w-12 h-12 rounded-2xl bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center mb-2 text-emerald-400">
              <CheckCircle2 className="w-7 h-7" />
            </div>
            <h3 className="text-lg sm:text-xl font-black text-white mb-1">도크 안전 접안 성공!</h3>
            <div className="text-2xl sm:text-3xl font-black text-amber-300 mb-4 tabular-nums">
              {score.toLocaleString()}점
            </div>
            <button
              onClick={startGame}
              className="px-6 py-2.5 bg-sky-600 hover:bg-sky-500 active:scale-95 text-white font-black text-sm rounded-xl flex items-center gap-2 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              다시 출항하기
            </button>
          </div>
        )}

        {/* GAMEOVER Overlay */}
        {gameState === "GAMEOVER" && (
          <div className="absolute inset-0 bg-slate-950/90 backdrop-blur-md flex flex-col items-center justify-center p-5 text-center z-20 animate-in fade-in zoom-in-95">
            <div className="w-12 h-12 rounded-2xl bg-rose-500/20 border border-rose-500/30 flex items-center justify-center mb-2 text-rose-400">
              <ShieldAlert className="w-7 h-7" />
            </div>
            <h3 className="text-lg sm:text-xl font-black text-white mb-2">접안 실패</h3>
            <div className="text-xs sm:text-sm font-bold text-rose-300 mb-5 max-w-md bg-rose-950/60 px-4 py-2.5 rounded-xl border border-rose-800">
              {failReason}
            </div>
            <button
              onClick={startGame}
              className="px-6 py-2.5 bg-sky-600 hover:bg-sky-500 active:scale-95 text-white font-black text-sm rounded-xl flex items-center gap-2 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              다시 도전하기
            </button>
          </div>
        )}
      </div>

      {/* Bottom Controls */}
      <div className="flex flex-wrap items-center justify-between px-3 py-2 bg-slate-900 border-t border-slate-800 shrink-0 z-10 gap-2">
        <button
          onClick={() => switchActiveTug(activeTug === "BOW" ? "STERN" : "BOW")}
          className={`px-3 h-9 border rounded-lg flex items-center gap-1.5 text-xs font-black active:scale-95 cursor-pointer ${
            activeTug === "BOW"
              ? "bg-amber-950/80 border-amber-500 text-amber-300"
              : "bg-sky-950/80 border-sky-500 text-sky-300"
          }`}
        >
          <Sliders className="w-3.5 h-3.5" />
          <span>{activeTug === "BOW" ? "선수 1호 → 2호 전환 [Tab]" : "선미 2호 → 1호 전환 [Tab]"}</span>
        </button>

        <div className="flex gap-1.5">
          <button
            onPointerDown={() => { keysRef.current.left = true; stateRef.current.activeTugInputCount++; }}
            onPointerUp={() => (keysRef.current.left = false)}
            onPointerLeave={() => (keysRef.current.left = false)}
            className="w-10 h-9 bg-slate-800 active:bg-slate-700 border border-slate-700 rounded-lg flex items-center justify-center text-slate-200 cursor-pointer"
            title="좌측 견인"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <button
            onPointerDown={() => { keysRef.current.up = true; stateRef.current.activeTugInputCount++; }}
            onPointerUp={() => (keysRef.current.up = false)}
            onPointerLeave={() => (keysRef.current.up = false)}
            className="w-10 h-9 bg-slate-800 active:bg-slate-700 border border-slate-700 rounded-lg flex items-center justify-center text-slate-200 cursor-pointer"
            title="상단 견인"
          >
            <ArrowUp className="w-4 h-4" />
          </button>
          <button
            onPointerDown={() => { keysRef.current.down = true; stateRef.current.activeTugInputCount++; }}
            onPointerUp={() => (keysRef.current.down = false)}
            onPointerLeave={() => (keysRef.current.down = false)}
            className="w-10 h-9 bg-slate-800 active:bg-slate-700 border border-slate-700 rounded-lg flex items-center justify-center text-slate-200 cursor-pointer"
            title="하단 제동"
          >
            <ArrowDown className="w-4 h-4" />
          </button>
          <button
            onPointerDown={() => { keysRef.current.right = true; stateRef.current.activeTugInputCount++; }}
            onPointerUp={() => (keysRef.current.right = false)}
            onPointerLeave={() => (keysRef.current.right = false)}
            className="w-10 h-9 bg-slate-800 active:bg-slate-700 border border-slate-700 rounded-lg flex items-center justify-center text-slate-200 cursor-pointer"
            title="우측 견인"
          >
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        <button
          onPointerDown={() => { keysRef.current.boost = true; stateRef.current.activeTugInputCount++; }}
          onPointerUp={() => (keysRef.current.boost = false)}
          onPointerLeave={() => (keysRef.current.boost = false)}
          className="px-3.5 h-9 bg-sky-600 hover:bg-sky-500 active:scale-95 border border-sky-400/50 rounded-lg flex items-center gap-1.5 text-white font-black text-xs cursor-pointer"
        >
          <Anchor className="w-3.5 h-3.5" />
          부스트 [Space]
        </button>
      </div>
    </div>
  );
}
