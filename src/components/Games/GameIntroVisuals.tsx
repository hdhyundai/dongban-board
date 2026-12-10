import React, { useState } from "react";
import {
  GAME_VISUAL_MAP,
  GAME_LIST,
  GameVisualMeta,
  getSplitImgPositionClass,
  getSplitObjectPosition,
} from "../../lib/visualAssets";

export function GameArtCanvas({
  game,
  className = "",
  imgClassName = "",
}: {
  game: GameVisualMeta;
  className?: string;
  imgClassName?: string;
}) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        className={`relative w-full h-full overflow-hidden bg-gradient-to-br ${game.fallbackGradient} ${className}`}
      />
    );
  }

  return (
    <div className={`relative w-full h-full overflow-hidden ${className}`}>
      <img
        src={game.image}
        alt={game.alt}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        style={{
          objectPosition: getSplitObjectPosition(game.split, game.focalY),
        }}
        className={`${getSplitImgPositionClass(game.split)} ${imgClassName}`}
      />
    </div>
  );
}

/**
 * Full-bleed atmospheric dimmed key-art backdrop for each game's READY / briefing screen.
 */
export function GameIntroBackdrop({ gameId }: { gameId: string }) {
  const game = GAME_VISUAL_MAP[gameId] || GAME_LIST[0];

  return (
    <div className="absolute inset-0 overflow-hidden pointer-events-none select-none z-0">
      <GameArtCanvas
        game={game}
        imgClassName="opacity-35 blur-[2px] scale-[1.03]"
      />
      <div className="absolute inset-0 bg-gradient-to-b from-slate-950/70 via-slate-950/84 to-slate-950/95" />
    </div>
  );
}

/**
 * Framed arcade key-art poster header displayed inside each game's READY / How-to-Play screen.
 */
export function GameIntroBanner({
  gameId,
  title,
  subtitle,
  badge,
  icon,
  compact = false,
}: {
  gameId: string;
  title?: string;
  subtitle?: string;
  badge?: string;
  icon?: React.ReactNode;
  compact?: boolean;
}) {
  const game = GAME_VISUAL_MAP[gameId] || GAME_LIST[0];

  return (
    <div
      className={`relative z-10 w-full max-w-[500px] ${
        compact ? "h-24 sm:h-28 mb-2.5" : "h-28 sm:h-36 mb-3 sm:mb-4"
      } rounded-2xl overflow-hidden border border-white/20 shadow-[0_14px_38px_rgba(0,0,0,0.65)] shrink-0 text-left`}
    >
      {/* Crisp Vivid Key Art */}
      <GameArtCanvas game={game} />

      {/* Readability Contrast Scrims */}
      <div className="absolute inset-0 bg-gradient-to-t from-slate-950/96 via-slate-950/45 to-slate-950/25" />
      <div className="absolute inset-0 bg-gradient-to-r from-slate-950/75 via-transparent to-slate-950/30" />

      {/* Top Row Badges */}
      <div className="absolute top-2.5 left-3 right-3 flex items-center justify-between gap-2 z-10">
        <span
          className={`inline-flex items-center gap-1.5 text-[10px] sm:text-[11px] font-black px-2 py-0.5 rounded-md border backdrop-blur-md ${game.badgeStyle}`}
        >
          {icon && <span className="shrink-0">{icon}</span>}
          <span>{badge || `${game.category} · ${game.badge}`}</span>
        </span>
        <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-slate-950/80 text-slate-200 border border-white/15 backdrop-blur-md shrink-0">
          난이도 · {game.difficulty}
        </span>
      </div>

      {/* Bottom Title & Mission Subtitle */}
      <div className="absolute bottom-2.5 left-3.5 right-3.5 z-10">
        <h3 className="text-base sm:text-xl font-black text-white tracking-tight drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)] leading-tight truncate">
          {title || game.title}
        </h3>
        <p className="text-[11px] sm:text-xs text-slate-200/95 font-medium mt-0.5 line-clamp-1 drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]">
          {subtitle || game.tagline}
        </p>
      </div>
    </div>
  );
}
