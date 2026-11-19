import React, { useEffect, useRef, useState, useCallback } from "react";
import { Play, RotateCcw, Volume2, VolumeX, Trophy, Anchor, Wind, Flame } from "lucide-react";
import confetti from "canvas-confetti";
import { gameAudio } from "../../lib/gameSounds";
import { getGameCanvasFont } from "../../lib/gameFonts";
import { CanvasFXManager, setupHiDPICanvas } from "../../lib/gameEffects";

interface CraneStackGameProps {
  onFinish: (score: number) => void;
}

interface Block {
  x: number;
  y: number;
  width: number;
  height: number;
  color: string;
  accent: string;
  type: string;
  code: string;
  weldFlash: number; // 1 -> 0 white-hot weld seam glow after placement
  isPerfect?: boolean;
}

interface FallingPiece {
  x: number;
  y: number;
  width: number;
  height: number;
  color: string;
  vx: number;
  vy: number;
  angle: number;
  vAngle: number;
}

const BLOCK_TYPES = [
  { name: "선저 외판 블록", code: "B-101", color: "#0b3b6e", accent: "#38bdf8" },
  { name: "이중저 구조 블록", code: "DB-204", color: "#155e75", accent: "#22d3ee" },
  { name: "화물창 격벽 블록", code: "BH-302", color: "#1d4ed8", accent: "#60a5fa" },
  { name: "LNG 극저온 탱크", code: "LNG-401", color: "#047857", accent: "#34d399" },
  { name: "메인 엔진 룸 블록", code: "ER-505", color: "#b91c1c", accent: "#fb923c" },
  { name: "상갑판 외판 블록", code: "DK-608", color: "#3730a3", accent: "#818cf8" },
  { name: "스마트 휠하우스", code: "WH-701", color: "#b45309", accent: "#fbbf24" },
  { name: "친환경 윙 세일", code: "WS-880", color: "#0f766e", accent: "#5eead4" },
];

// Deterministic shipyard skyline stars
const STARS = Array.from({ length: 42 }, (_, i) => ({
  x: ((i * 73 + 17) % 100) / 100,
  y: ((i * 41 + 11) % 62) / 100,
  r: 0.7 + ((i * 19) % 10) * 0.12,
  phase: i * 0.7,
}));

export default function CraneStackGame({ onFinish }: CraneStackGameProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fxRef = useRef(new CanvasFXManager());

  const [gameState, setGameState] = useState<"READY" | "PLAYING" | "GAMEOVER">("READY");
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [maxCombo, setMaxCombo] = useState(0);
  const [blockCount, setBlockCount] = useState(0);
  const [windSpeed, setWindSpeed] = useState(0);
  const [isFever, setIsFever] = useState(false);
  const [isMuted, setIsMuted] = useState(gameAudio.getMuted());

  const stateRef = useRef({
    isPlaying: false,
    score: 0,
    combo: 0,
    maxCombo: 0,
    blockCount: 0,
    initialWidth: 200,
    blocks: [] as Block[],
    currentBlock: {
      x: 100,
      y: 0,
      width: 200,
      height: 30,
      vx: 240, // px/sec (dt-based!)
      color: BLOCK_TYPES[0].color,
      accent: BLOCK_TYPES[0].accent,
      type: BLOCK_TYPES[0].name,
      code: BLOCK_TYPES[0].code,
    },
    fallingPieces: [] as FallingPiece[],
    cameraY: 0,
    targetCameraY: 0,
    craneTrolleyX: 400,
    cableSwing: 0,
    windForce: 0, // px/s drift applied subtly to speed asymmetry
    targetWind: 0,
    baseY: 440,
    logicalW: 800,
    logicalH: 520,
    dpr: 1,
  });

  const toggleSound = (e: React.MouseEvent) => {
    e.stopPropagation();
    setIsMuted(gameAudio.toggleMute());
  };

  const startGame = useCallback((e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const s = stateRef.current;
    fxRef.current.reset();

    s.isPlaying = true;
    s.score = 0;
    s.combo = 0;
    s.maxCombo = 0;
    s.blockCount = 0;
    s.cameraY = 0;
    s.targetCameraY = 0;
    s.fallingPieces = [];
    s.windForce = 0;
    s.targetWind = 0;

    const baseY = s.logicalH - 68;
    s.baseY = baseY;

    const initialWidth = Math.min(230, Math.max(150, s.logicalW * 0.36));
    s.initialWidth = initialWidth;

    s.blocks = [
      {
        x: s.logicalW / 2 - initialWidth / 2,
        y: baseY,
        width: initialWidth,
        height: 34,
        color: "#1e293b",
        accent: "#f59e0b",
        type: "제1도크 선저 킬블록",
        code: "KEEL-00",
        weldFlash: 0,
      },
    ];

    s.currentBlock = {
      x: 36,
      y: baseY - 34 - 46,
      width: initialWidth,
      height: 30,
      vx: 230,
      color: BLOCK_TYPES[0].color,
      accent: BLOCK_TYPES[0].accent,
      type: BLOCK_TYPES[0].name,
      code: BLOCK_TYPES[0].code,
    };
    s.craneTrolleyX = s.currentBlock.x + initialWidth / 2;

    setScore(0);
    setCombo(0);
    setMaxCombo(0);
    setBlockCount(0);
    setWindSpeed(0);
    setIsFever(false);
    setGameState("PLAYING");
    gameAudio.playStart();
  }, []);

  const handleDrop = useCallback(() => {
    const s = stateRef.current;
    if (!s.isPlaying) return;

    const fx = fxRef.current;
    const topBlock = s.blocks[s.blocks.length - 1];
    const curr = s.currentBlock;

    const diff = curr.x - topBlock.x;
    const absDiff = Math.abs(diff);
    const screenY = curr.y + s.cameraY;

    // Complete miss -> Crane drop accident
    if (absDiff >= curr.width - 2) {
      gameAudio.playBomb();
      gameAudio.playFailure();
      fx.triggerShake(12, 0.35);
      fx.triggerFlash("#ef4444", 0.3);

      s.fallingPieces.push({
        x: curr.x,
        y: curr.y,
        width: curr.width,
        height: curr.height,
        color: curr.color,
        vx: curr.vx * 0.25,
        vy: 60,
        angle: 0,
        vAngle: curr.vx >= 0 ? 2.4 : -2.4,
      });

      fx.addPopup(curr.x + curr.width / 2, Math.max(80, screenY), "탑재 이탈!", "#f87171", {
        subtext: "블록 낙하 사고",
        scale: 1.15,
      });

      s.isPlaying = false;
      setGameState("GAMEOVER");
      onFinish(s.score);
      return;
    }

    let newWidth = curr.width;
    let newX = curr.x;
    let isPerfect = false;
    const perfectTolerance = 5.5;

    if (absDiff <= perfectTolerance) {
      isPerfect = true;
      newX = topBlock.x;
      s.combo += 1;
      s.maxCombo = Math.max(s.maxCombo, s.combo);

      const feverActive = s.combo >= 5;
      if (s.combo === 5) {
        gameAudio.playFever();
        fx.triggerFlash("#fbbf24", 0.28);
        fx.addPopup(s.logicalW / 2, 110, "GOLDEN FEVER x2!", "#fbbf24", {
          subtext: "5연속 정밀 탑재 달성",
          scale: 1.25,
          duration: 1.2,
        });
      } else {
        gameAudio.playPerfect(Math.min(s.combo, 8));
      }

      // Width recovery reward on 3+ combo if narrower than initial width
      let recovered = false;
      if (s.combo >= 3 && newWidth < s.initialWidth) {
        const gain = Math.min(16, s.initialWidth - newWidth);
        newWidth += gain;
        newX -= gain / 2;
        recovered = true;
      }

      const multiplier = feverActive ? 2 : 1;
      const pts = (900 + s.combo * 240) * multiplier;
      s.score += pts;

      fx.triggerShake(feverActive ? 6 : 3.5, 0.16);
      fx.triggerHitStop(0.035);
      fx.addRing(newX + newWidth / 2, topBlock.y, newWidth * 0.72, feverActive ? "#fbbf24" : "#34d399", {
        lineWidth: feverActive ? 4 : 3,
      });

      // Welding spark shower along the entire seam
      const sparkCount = feverActive ? 40 : 26;
      for (let i = 0; i < sparkCount; i++) {
        const sx = newX + (i / Math.max(1, sparkCount - 1)) * newWidth;
        fx.burstSparks(sx, topBlock.y, 1, feverActive ? ["#fde047", "#ffffff", "#f97316"] : ["#fbbf24", "#ffffff", "#38bdf8"], {
          speedMin: 55,
          speedMax: 210,
          angleMin: -Math.PI,
          angleMax: 0,
          gravity: 340,
        });
      }

      fx.addPopup(
        newX + newWidth / 2,
        Math.max(76, topBlock.y + s.cameraY - 18),
        `PERFECT! +${pts.toLocaleString()}`,
        feverActive ? "#fde047" : "#34d399",
        {
          subtext: recovered ? "블록 폭 복원 +16mm" : `${s.combo}연속 0mm 정밀 탑재`,
          scale: feverActive ? 1.15 : 1.05,
        }
      );
      setIsFever(feverActive);
    } else {
      // Overhang precision cutting
      newWidth = curr.width - absDiff;
      s.combo = 0;
      setIsFever(false);
      const fitRatio = newWidth / topBlock.width;
      const pts = Math.round(350 + fitRatio * 450);
      s.score += pts;

      gameAudio.playSlice();
      fx.triggerShake(2.5, 0.12);

      const slicedX = diff > 0 ? topBlock.x + topBlock.width : curr.x;
      newX = diff > 0 ? topBlock.x + diff : topBlock.x;

      s.fallingPieces.push({
        x: slicedX,
        y: topBlock.y - curr.height,
        width: absDiff,
        height: curr.height,
        color: curr.color,
        vx: (diff > 0 ? 1 : -1) * 95,
        vy: -30,
        angle: 0,
        vAngle: (diff > 0 ? 1 : -1) * 3.2,
      });

      fx.burstSparks(
        diff > 0 ? topBlock.x + topBlock.width : topBlock.x,
        topBlock.y - curr.height / 2,
        16,
        ["#fb923c", "#fde047", "#ffffff"],
        { speedMin: 70, speedMax: 200, gravity: 380 }
      );

      fx.addPopup(
        newX + newWidth / 2,
        Math.max(76, topBlock.y + s.cameraY - 14),
        `+${pts.toLocaleString()}`,
        "#38bdf8",
        { subtext: `오차 ${Math.round(absDiff)}mm 절삭`, scale: 0.92 }
      );
    }

    const placedBlock: Block = {
      x: newX,
      y: topBlock.y - curr.height,
      width: newWidth,
      height: curr.height,
      color: curr.color,
      accent: curr.accent,
      type: curr.type,
      code: curr.code,
      weldFlash: isPerfect ? 1.0 : 0.45,
      isPerfect,
    };
    s.blocks.push(placedBlock);

    s.blockCount += 1;
    setScore(s.score);
    setCombo(s.combo);
    setMaxCombo(s.maxCombo);
    setBlockCount(s.blockCount);

    if (s.blockCount % 8 === 0) {
      confetti({ particleCount: 55, spread: 65, origin: { y: 0.58 } });
    }

    // Dynamic coastal wind gusts starting from floor 6+
    if (s.blockCount >= 6) {
      const windMag = Math.min(75, 22 + (s.blockCount - 6) * 5.5);
      const dir = s.blockCount % 3 === 0 ? -1 : 1;
      s.targetWind = dir * windMag;
      setWindSpeed(Math.round(s.targetWind / 4));
    }

    // Smooth camera ascent
    const visibleFloors = Math.max(4, Math.floor((s.logicalH - 220) / curr.height));
    if (s.blocks.length > visibleFloors) {
      s.targetCameraY = (s.blocks.length - visibleFloors) * curr.height;
    }

    // Spawn next suspended hull block
    const nextType = BLOCK_TYPES[s.blockCount % BLOCK_TYPES.length];
    const baseSpeed = 235 + Math.min(250, s.blockCount * 14);
    const fromLeft = s.blockCount % 2 === 0;
    s.currentBlock = {
      x: fromLeft ? 24 : s.logicalW - newWidth - 24,
      y: placedBlock.y - curr.height - 44,
      width: newWidth,
      height: 30,
      vx: (fromLeft ? 1 : -1) * baseSpeed,
      color: nextType.color,
      accent: nextType.accent,
      type: nextType.name,
      code: nextType.code,
    };
  }, [onFinish]);

  // Keyboard support (Space / Enter)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.code === "Space" || e.key === "Enter") {
        if (stateRef.current.isPlaying) {
          e.preventDefault();
          handleDrop();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleDrop]);

  // Main HiDPI 60fps Canvas Loop
  useEffect(() => {
    const canvas = canvasRef.current;
    const container = mountRef.current;
    if (!canvas || !container) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const resize = () => {
      const rect = container.getBoundingClientRect();
      if (rect.width < 50 || rect.height < 50) return;
      const { w, h, dpr } = setupHiDPICanvas(canvas, rect.width, rect.height);
      stateRef.current.logicalW = w;
      stateRef.current.logicalH = h;
      stateRef.current.dpr = dpr;
      if (!stateRef.current.isPlaying) {
        stateRef.current.baseY = h - 68;
      }
    };

    const ro = new ResizeObserver(resize);
    ro.observe(container);
    resize();

    let animId = 0;
    let lastTime = performance.now();

    const drawDetailedBlock = (
      x: number,
      y: number,
      w: number,
      h: number,
      color: string,
      accent: string,
      label: string,
      code: string,
      weldFlash: number,
      feverGlow: boolean
    ) => {
      // Metallic vertical gradient body
      const grad = ctx.createLinearGradient(x, y, x, y + h);
      grad.addColorStop(0, color);
      grad.addColorStop(0.5, color);
      grad.addColorStop(1, "#090f1d");
      ctx.fillStyle = grad;
      ctx.fillRect(x, y, w, h);

      // Specular top bevel
      ctx.fillStyle = feverGlow ? "rgba(253, 224, 71, 0.55)" : "rgba(255, 255, 255, 0.26)";
      ctx.fillRect(x, y, w, 3);

      // Bottom weld seam shadow
      ctx.fillStyle = "rgba(0, 0, 0, 0.45)";
      ctx.fillRect(x, y + h - 3, w, 3);

      // Vertical hull stiffener ribs
      ctx.strokeStyle = "rgba(255, 255, 255, 0.12)";
      ctx.lineWidth = 1;
      const ribStep = 26;
      for (let rx = x + ribStep; rx < x + w - 8; rx += ribStep) {
        ctx.beginPath();
        ctx.moveTo(rx, y + 3);
        ctx.lineTo(rx, y + h - 3);
        ctx.stroke();
      }

      // Accent edge strips (port & starboard weld markings)
      ctx.fillStyle = feverGlow ? "#fbbf24" : accent;
      ctx.fillRect(x, y + 3, 4, h - 6);
      ctx.fillRect(x + w - 4, y + 3, 4, h - 6);

      // Outer structural outline
      ctx.strokeStyle = feverGlow ? "rgba(250, 204, 21, 0.8)" : "rgba(226, 232, 240, 0.28)";
      ctx.lineWidth = feverGlow ? 1.6 : 1;
      ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);

      // White-hot weld flash along bottom seam on landing
      if (weldFlash > 0.02) {
        ctx.save();
        ctx.globalAlpha = weldFlash;
        ctx.fillStyle = "#fef08a";
        ctx.shadowColor = "#f59e0b";
        ctx.shadowBlur = 14;
        ctx.fillRect(x - 2, y + h - 3, w + 4, 4);
        ctx.restore();
      }

      // Block designation text
      if (w >= 78) {
        ctx.fillStyle = "rgba(255, 255, 255, 0.92)";
        ctx.font = getGameCanvasFont(10, "bold");
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        const displayLabel = w > 140 ? `${code} · ${label}` : code;
        ctx.fillText(displayLabel, x + w / 2, y + h / 2 + 0.5);
      }
    };

    const render = (now: number) => {
      const rawDt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      const s = stateRef.current;
      const fx = fxRef.current;
      const dt = fx.step(rawDt);

      const w = s.logicalW;
      const h = s.logicalH;
      const dpr = s.dpr;
      const feverActive = s.combo >= 5;

      // Update simulation with frame-rate-independent dt
      if (s.isPlaying && dt > 0) {
        s.windForce += (s.targetWind - s.windForce) * Math.min(1, dt * 3);
        const curr = s.currentBlock;
        const effectiveVx = curr.vx + s.windForce * 0.45;
        curr.x += effectiveVx * dt;

        const margin = 18;
        if (curr.x <= margin) {
          curr.x = margin;
          curr.vx = Math.abs(curr.vx);
        } else if (curr.x + curr.width >= w - margin) {
          curr.x = w - margin - curr.width;
          curr.vx = -Math.abs(curr.vx);
        }

        s.craneTrolleyX = curr.x + curr.width / 2;
        s.cableSwing = Math.sin(now * 0.0055) * 3.5 + (s.windForce / 40) * 4;
      }

      // Smooth damped camera tracking
      s.cameraY += (s.targetCameraY - s.cameraY) * Math.min(1, rawDt * 7.5);

      // Decay weld seam flashes
      for (const b of s.blocks) {
        if (b.weldFlash > 0) b.weldFlash = Math.max(0, b.weldFlash - rawDt * 2.4);
      }

      // Falling sliced blocks physics (dt-based)
      for (let i = s.fallingPieces.length - 1; i >= 0; i--) {
        const piece = s.fallingPieces[i];
        piece.x += piece.vx * rawDt;
        piece.y += piece.vy * rawDt;
        piece.vy += 880 * rawDt;
        piece.angle += piece.vAngle * rawDt;
        if (piece.y > h + s.cameraY + 140) {
          s.fallingPieces.splice(i, 1);
        }
      }

      // ---------------- RENDER ----------------
      ctx.save();
      ctx.scale(dpr, dpr);
      const shake = fx.getShakeOffset();
      ctx.translate(shake.x, shake.y);

      // 1. Dynamic Shipyard Sky (transitions subtly from deep harbor night to dawn glow as tower rises)
      const altitudeRatio = Math.min(1, s.blockCount / 22);
      const skyGrad = ctx.createLinearGradient(0, 0, 0, h);
      skyGrad.addColorStop(0, feverActive ? "#1c1330" : "#050b18");
      skyGrad.addColorStop(0.55, altitudeRatio > 0.5 ? "#162d54" : "#0f1e3a");
      skyGrad.addColorStop(1, feverActive ? "#3b2314" : "#1c3861");
      ctx.fillStyle = skyGrad;
      ctx.fillRect(-16, -16, w + 32, h + 32);

      // Twinkling stars in upper sky
      for (const st of STARS) {
        const twinkle = 0.35 + 0.5 * Math.sin(now * 0.002 + st.phase);
        ctx.fillStyle = `rgba(226, 232, 240, ${twinkle * (0.4 + altitudeRatio * 0.6)})`;
        ctx.beginPath();
        ctx.arc(st.x * w, st.y * h, st.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // 2. Parallax Yeongam Shipyard Skyline Silhouettes (moves at 22% camera speed)
      const bgShiftY = s.cameraY * 0.22;
      ctx.save();
      ctx.translate(0, bgShiftY);
      const horizonY = h - 78;

      // Distant silhouette gantry cranes & dock sheds
      ctx.fillStyle = "rgba(10, 19, 36, 0.72)";
      ctx.fillRect(0, horizonY - 26, w, 140);

      // Left background Goliath silhouette
      ctx.strokeStyle = "rgba(148, 163, 184, 0.14)";
      ctx.lineWidth = 3;
      const gLeftX = w * 0.14;
      ctx.beginPath();
      ctx.moveTo(gLeftX - 38, horizonY);
      ctx.lineTo(gLeftX - 24, horizonY - 120);
      ctx.lineTo(gLeftX + 68, horizonY - 120);
      ctx.lineTo(gLeftX + 82, horizonY);
      ctx.stroke();

      // Right background crane silhouette
      const gRightX = w * 0.84;
      ctx.beginPath();
      ctx.moveTo(gRightX - 58, horizonY);
      ctx.lineTo(gRightX - 44, horizonY - 105);
      ctx.lineTo(gRightX + 36, horizonY - 105);
      ctx.lineTo(gRightX + 48, horizonY);
      ctx.stroke();

      // Warm shipyard floodlight reflections along horizon
      for (let lx = 40; lx < w; lx += 85) {
        const lg = ctx.createRadialGradient(lx, horizonY - 12, 1, lx, horizonY - 12, 24);
        lg.addColorStop(0, "rgba(251, 191, 36, 0.26)");
        lg.addColorStop(1, "rgba(251, 191, 36, 0)");
        ctx.fillStyle = lg;
        ctx.beginPath();
        ctx.arc(lx, horizonY - 12, 24, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // 3. World Space (Camera Translated)
      ctx.save();
      ctx.translate(0, s.cameraY);

      // Concrete Drydock Floor & Hazard Rim
      const dockY = s.baseY;
      const floorGrad = ctx.createLinearGradient(0, dockY + 34, 0, dockY + 140);
      floorGrad.addColorStop(0, "#1e293b");
      floorGrad.addColorStop(1, "#090f1a");
      ctx.fillStyle = floorGrad;
      ctx.fillRect(-16, dockY + 34, w + 32, 180);

      // Yellow/black industrial dock curb
      for (let sx = 0; sx < w; sx += 28) {
        ctx.fillStyle = (sx / 28) % 2 === 0 ? "#eab308" : "#0f172a";
        ctx.fillRect(sx, dockY + 34, 28, 5);
      }

      // Keel support stanchions
      for (let bx = 28; bx < w - 28; bx += 68) {
        ctx.fillStyle = "#334155";
        ctx.fillRect(bx, dockY + 18, 40, 16);
        ctx.fillStyle = "#92400e";
        ctx.fillRect(bx + 2, dockY + 14, 36, 4);
      }

      // Laser Vertical Alignment Guide (helps early floors, fades subtly for mastery)
      if (s.isPlaying && s.blocks.length > 0) {
        const top = s.blocks[s.blocks.length - 1];
        const curr = s.currentBlock;
        const aligned = Math.abs(curr.x - top.x) <= 5.5;
        const guideAlpha = Math.max(0.12, 0.45 - s.blockCount * 0.02);

        ctx.save();
        ctx.setLineDash([5, 5]);
        ctx.lineWidth = aligned ? 2 : 1;
        ctx.strokeStyle = aligned
          ? "rgba(52, 211, 153, 0.85)"
          : `rgba(56, 189, 248, ${guideAlpha})`;
        ctx.beginPath();
        ctx.moveTo(top.x, top.y);
        ctx.lineTo(top.x, curr.y - 12);
        ctx.moveTo(top.x + top.width, top.y);
        ctx.lineTo(top.x + top.width, curr.y - 12);
        ctx.stroke();
        ctx.restore();
      }

      // Render Stacked Hull Blocks
      for (let i = 0; i < s.blocks.length; i++) {
        const b = s.blocks[i];
        if (b.y + s.cameraY > h + 60) continue; // cull off-screen bottom blocks for performance
        drawDetailedBlock(
          b.x,
          b.y,
          b.width,
          b.height,
          b.color,
          b.accent,
          b.type,
          b.code,
          b.weldFlash,
          Boolean(b.isPerfect && feverActive && i === s.blocks.length - 1)
        );
      }

      // Render Falling Sliced Debris
      for (const p of s.fallingPieces) {
        ctx.save();
        ctx.translate(p.x + p.width / 2, p.y + p.height / 2);
        ctx.rotate(p.angle);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.width / 2, -p.height / 2, p.width, p.height);
        ctx.strokeStyle = "rgba(251, 191, 36, 0.55)";
        ctx.lineWidth = 1.2;
        ctx.strokeRect(-p.width / 2, -p.height / 2, p.width, p.height);
        ctx.restore();
      }

      // Render Active Goliath Crane & Suspended Block
      if (s.isPlaying) {
        const curr = s.currentBlock;
        const beamY = curr.y - 96;
        const trolleyX = s.craneTrolleyX + s.cableSwing;

        // Overhead Goliath Gantry Beam
        const beamGrad = ctx.createLinearGradient(0, beamY - 22, 0, beamY);
        beamGrad.addColorStop(0, feverActive ? "#fde047" : "#f59e0b");
        beamGrad.addColorStop(1, feverActive ? "#d97706" : "#b45309");
        ctx.fillStyle = beamGrad;
        ctx.fillRect(-16, beamY - 20, w + 32, 16);

        // Diagonal truss ribs on gantry beam
        ctx.strokeStyle = "rgba(15, 23, 42, 0.45)";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        for (let tx = 0; tx < w; tx += 26) {
          ctx.moveTo(tx, beamY - 20);
          ctx.lineTo(tx + 13, beamY - 4);
          ctx.lineTo(tx + 26, beamY - 20);
        }
        ctx.stroke();

        // Trolley Carriage
        ctx.fillStyle = "#0f172a";
        ctx.fillRect(trolleyX - 24, beamY - 18, 48, 22);
        ctx.strokeStyle = "#f59e0b";
        ctx.lineWidth = 1.5;
        ctx.strokeRect(trolleyX - 24, beamY - 18, 48, 22);

        // Spreader Bar
        const spreaderY = curr.y - 26;
        const spreaderW = Math.max(36, curr.width * 0.72);
        const spreaderX = curr.x + curr.width / 2;

        // Main Hoist Wire Ropes (Trolley -> Spreader)
        ctx.strokeStyle = "#cbd5e1";
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(trolleyX - 10, beamY + 4);
        ctx.lineTo(spreaderX - spreaderW * 0.35, spreaderY);
        ctx.moveTo(trolleyX + 10, beamY + 4);
        ctx.lineTo(spreaderX + spreaderW * 0.35, spreaderY);
        ctx.stroke();

        // Spreader Steel Beam
        ctx.fillStyle = "#f59e0b";
        ctx.fillRect(spreaderX - spreaderW / 2, spreaderY, spreaderW, 6);

        // Sling Shackles (Spreader -> Block Lug)
        ctx.strokeStyle = "#94a3b8";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(spreaderX - spreaderW / 2 + 4, spreaderY + 6);
        ctx.lineTo(curr.x + 12, curr.y);
        ctx.moveTo(spreaderX + spreaderW / 2 - 4, spreaderY + 6);
        ctx.lineTo(curr.x + curr.width - 12, curr.y);
        ctx.stroke();

        // Active Block
        drawDetailedBlock(
          curr.x,
          curr.y,
          curr.width,
          curr.height,
          curr.color,
          curr.accent,
          curr.type,
          curr.code,
          0,
          feverActive
        );
      }

      // World-space FX (sparks & shockwaves)
      fx.renderWorldFX(ctx);
      ctx.restore(); // end camera translate

      // Screen-space FX (flashes & floating score popups)
      fx.renderScreenFX(ctx, w, h);

      ctx.restore(); // end DPR + shake
      animId = requestAnimationFrame(render);
    };

    animId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(animId);
      ro.disconnect();
    };
  }, []);

  return (
    <div
      ref={mountRef}
      onClick={handleDrop}
      className="relative w-full h-full flex-1 min-h-0 flex flex-col bg-slate-950 rounded-xl lg:rounded-2xl overflow-hidden select-none font-hd cursor-pointer"
    >
      <canvas ref={canvasRef} className="w-full h-full flex-1 min-h-0 relative touch-none block" />

      {/* Clean Top HUD Bar */}
      <div className="absolute top-2.5 left-3 right-3 flex items-center justify-between pointer-events-none z-10 gap-2">
        <div className="flex items-center gap-3 bg-slate-950/85 backdrop-blur-md border border-slate-700/70 rounded-xl px-3.5 py-1.5 shadow-lg">
          <div className="flex items-center gap-1.5">
            <Anchor className="w-4 h-4 text-amber-400 shrink-0" />
            <span className="text-xs font-black text-white whitespace-nowrap">골리앗 크레인 탑재</span>
          </div>
          <span className="text-slate-600 text-xs" aria-hidden="true">·</span>
          <span className="text-xs font-bold text-slate-300 tabular-nums whitespace-nowrap">
            {blockCount}단 탑재
          </span>
          {combo >= 2 && (
            <>
              <span className="text-slate-600 text-xs" aria-hidden="true">·</span>
              <span className={`text-xs font-black flex items-center gap-1 whitespace-nowrap ${isFever ? "text-amber-300" : "text-emerald-400"}`}>
                <Flame className="w-3.5 h-3.5" />
                {isFever ? `FEVER x2 (${combo})` : `${combo} COMBO`}
              </span>
            </>
          )}
          {windSpeed !== 0 && gameState === "PLAYING" && (
            <>
              <span className="text-slate-600 text-xs hidden sm:inline" aria-hidden="true">·</span>
              <span className="hidden sm:flex items-center gap-1 text-xs font-bold text-sky-300 tabular-nums whitespace-nowrap">
                <Wind className="w-3.5 h-3.5" />
                돌풍 {Math.abs(windSpeed)}m/s {windSpeed > 0 ? "→" : "←"}
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-2 pointer-events-auto">
          <button
            onClick={toggleSound}
            className="p-2 bg-slate-900/90 hover:bg-slate-800 text-slate-300 rounded-xl border border-slate-700/80 shadow-md active:scale-95 transition-transform cursor-pointer"
            title={isMuted ? "소리 켜기" : "음소거"}
          >
            {isMuted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4 text-emerald-400" />}
          </button>

          <div className="bg-slate-950/90 border border-amber-500/35 rounded-xl px-3.5 py-1.5 shadow-lg flex items-center gap-1.5">
            <Trophy className="w-4 h-4 text-amber-400 shrink-0" />
            <span className="text-sm font-black text-amber-300 tabular-nums whitespace-nowrap">
              {score.toLocaleString()}점
            </span>
          </div>
        </div>
      </div>

      {/* Bottom Hint */}
      {gameState === "PLAYING" && (
        <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-10 pointer-events-none">
          <div className="px-4 py-1.5 bg-slate-950/80 backdrop-blur-md border border-slate-700/70 rounded-lg text-slate-300 text-xs font-semibold shadow-lg whitespace-nowrap">
            클릭 / 터치 또는 <span className="text-amber-300 font-bold">Spacebar</span>로 블록 정밀 탑재
          </div>
        </div>
      )}

      {/* Start / Game Over Overlay */}
      {gameState !== "PLAYING" && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute inset-0 bg-slate-950/85 backdrop-blur-md flex flex-col items-center justify-center p-6 z-20 text-center animate-in fade-in duration-200 cursor-default"
        >
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-amber-500 to-orange-600 flex items-center justify-center mb-3 shadow-xl shadow-amber-500/20">
            <Anchor className="w-6 h-6 text-slate-950 stroke-[2.5]" />
          </div>

          <h3 className="text-lg sm:text-xl font-black text-white mb-1 tracking-tight">
            {gameState === "READY" ? "골리앗 크레인 블록 탑재" : "선체 블록 탑재 완료"}
          </h3>

          {gameState === "READY" ? (
            <>
              <p className="text-xs sm:text-sm text-slate-300 mb-4">
                움직이는 선체 블록을 타이밍 맞춰 정중앙에 쌓아 올리세요.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 w-full max-w-lg mb-5 text-left">
                <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-2.5">
                  <div className="text-[11px] font-black text-amber-400 mb-0.5">클릭 · Space</div>
                  <div className="text-xs font-bold text-white">블록 투하</div>
                  <div className="text-[11px] text-slate-400 mt-0.5">삐져나간 부분은 절단</div>
                </div>
                <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-2.5">
                  <div className="text-[11px] font-black text-emerald-400 mb-0.5">3연속 정밀</div>
                  <div className="text-xs font-bold text-white">블록 폭 복원</div>
                  <div className="text-[11px] text-slate-400 mt-0.5">줄어든 폭이 다시 넓어짐</div>
                </div>
                <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-2.5">
                  <div className="text-[11px] font-black text-sky-400 mb-0.5">5연속 콤보</div>
                  <div className="text-xs font-bold text-white">피버 점수 2배</div>
                  <div className="text-[11px] text-slate-400 mt-0.5">상층부 돌풍 방향 주의</div>
                </div>
              </div>
            </>
          ) : (
            <p className="text-xs sm:text-sm text-slate-300 max-w-md mb-5 leading-relaxed tabular-nums">
              최종 점수 <strong className="text-amber-300">{score.toLocaleString()}점</strong> · 총 {blockCount}단 완성 · 최대 {maxCombo}콤보
            </p>
          )}

          <button
            onClick={startGame}
            className="px-7 py-2.5 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 font-black text-sm rounded-xl shadow-xl shadow-amber-500/25 flex items-center gap-2 transition-all active:scale-95 cursor-pointer"
          >
            {gameState === "READY" ? <Play className="w-4 h-4 fill-current" /> : <RotateCcw className="w-4 h-4" />}
            <span>{gameState === "READY" ? "탑재 시작" : "다시 도전"}</span>
          </button>
        </div>
      )}
    </div>
  );
}
