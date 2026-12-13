import React, { useState, useEffect } from "react";
import {
  X,
  Trophy,
  ChevronDown,
  ChevronUp,
  Anchor,
  Compass,
  Flame,
  Waves,
  Cog,
  Scan,
  Activity,
  ArrowLeftRight,
  Building2,
  Wrench,
  RotateCw,
  Crown,
  Sparkles,
  LayoutGrid,
  Play,
  ArrowLeft,
} from "lucide-react";
import { db } from "../../lib/firebase";
import {
  collection,
  query,
  orderBy,
  limit,
  getDocs,
  doc,
  setDoc,
  getDoc,
} from "firebase/firestore";
import { useAppStore } from "../../store/useAppStore";
import {
  GAME_LIST,
  GAME_VISUAL_MAP,
  GameVisualMeta,
  getSplitImgPositionClass,
  getSplitObjectPosition,
} from "../../lib/visualAssets";

// 11 Dedicated Shipyard Games
import CraneStackGame from "../Games/CraneStackGame";
import GoliathTurnoverGame from "../Games/GoliathTurnoverGame";
import WeldingMasterGame from "../Games/WeldingMasterGame";
import EngineRoomPipeGame from "../Games/EngineRoomPipeGame";
import HydraulicBoltingGame from "../Games/HydraulicBoltingGame";
import DockWaterGame from "../Games/DockWaterGame";
import TugboatPilotGame from "../Games/TugboatPilotGame";
import AnchorMooringGame from "../Games/AnchorMooringGame";
import PropellerTuneGame from "../Games/PropellerTuneGame";
import LNGTankInspectGame from "../Games/LNGTankInspectGame";
import OceanRunnerGame from "../Games/OceanRunnerGame";

interface GameScore {
  id: string;
  playerName: string;
  score: number;
  timestamp: number;
}

interface GamesModalProps {
  onClose: () => void;
}

const getMonthString = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};

function getGameIcon(id: string, className = "w-3.5 h-3.5") {
  switch (id) {
    case "crane":
      return <Anchor className={className} />;
    case "turnover":
      return <ArrowLeftRight className={className} />;
    case "welding":
      return <Flame className={className} />;
    case "pipe":
      return <Activity className={className} />;
    case "bolting":
      return <Wrench className={className} />;
    case "tugboat":
      return <Compass className={className} />;
    case "voyager":
      return <Compass className={className} />;
    case "dockwater":
      return <Waves className={className} />;
    case "mooring":
      return <Anchor className={className} />;
    case "propeller":
      return <Cog className={className} />;
    case "lnginspect":
      return <Scan className={className} />;
    default:
      return <Building2 className={className} />;
  }
}

function GameArtImage({
  game,
  className = "",
  hoverZoom = false,
}: {
  game: GameVisualMeta;
  className?: string;
  hoverZoom?: boolean;
}) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        className={`w-full h-full bg-gradient-to-br ${game.fallbackGradient} flex items-center justify-center ${className}`}
      >
        <div
          className="w-10 h-10 rounded-xl flex items-center justify-center border border-white/15 bg-white/10"
          style={{ color: game.accentHex }}
        >
          {getGameIcon(game.id, "w-5 h-5")}
        </div>
      </div>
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
        className={`${getSplitImgPositionClass(
          game.split
        )} transition-all duration-500 ${
          hoverZoom ? "group-hover:brightness-110" : ""
        }`}
      />
    </div>
  );
}

export default function GamesModal({ onClose }: GamesModalProps) {
  const { currentUser, members } = useAppStore();
  const [activeGame, setActiveGame] = useState<string>("crane");
  const [viewMode, setViewMode] = useState<"lobby" | "play">("lobby");
  const [leaderboard, setLeaderboard] = useState<GameScore[]>([]);
  const [loadingBoard, setLoadingBoard] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isMobileBoardOpen, setIsMobileBoardOpen] = useState(false);

  const activeMeta = GAME_VISUAL_MAP[activeGame] || GAME_LIST[0];

  /* Derive player name from logged-in user */
  const currentMember = members.find((m) => m.email === currentUser?.email);
  const extractName = (displayName?: string | null) => {
    if (!displayName) return currentUser?.email?.split("@")[0] || "익명 사용자";
    const parts = displayName.split(" ");
    if (parts.length >= 3 && /^\d+$/.test(parts[0])) return parts[1];
    if (
      parts.length === 2 &&
      ["사원", "대리", "과장", "차장", "부장", "책임", "수석"].includes(parts[1])
    )
      return parts[0];
    const match = displayName.match(/[가-힣]{2,4}/);
    return match ? match[0] : displayName;
  };

  const playerName = currentMember
    ? currentMember.name
    : extractName(currentUser?.displayName);

  const displayPlayerName = (nameOrId?: string) => {
    if (!nameOrId) return "익명 사용자";
    const member = members.find(
      (m) => m.email.split("@")[0] === nameOrId || m.name === nameOrId
    );
    return member ? member.name : nameOrId;
  };

  useEffect(() => {
    fetchLeaderboard(activeGame);
  }, [activeGame]);

  const fetchLeaderboard = async (gameId: string) => {
    setLoadingBoard(true);
    try {
      const monthStr = getMonthString();
      const q = query(
        collection(db, `games/${gameId}/monthly_scores/${monthStr}/scores`),
        orderBy("score", "desc"),
        limit(50)
      );
      const snapshot = await getDocs(q);
      const scores: GameScore[] = [];
      snapshot.forEach((docSnap) =>
        scores.push({ id: docSnap.id, ...docSnap.data() } as GameScore)
      );
      const uniqueScores: GameScore[] = [];
      const seenPlayers = new Set<string>();
      for (const s of scores) {
        if (!seenPlayers.has(s.playerName)) {
          seenPlayers.add(s.playerName);
          uniqueScores.push(s);
          if (uniqueScores.length === 10) break;
        }
      }
      setLeaderboard(uniqueScores);
    } catch (e) {
      console.error("Fetch leaderboard error:", e);
    } finally {
      setLoadingBoard(false);
    }
  };

  const handleRefresh = async () => {
    setIsRefreshing(true);
    await fetchLeaderboard(activeGame);
    setTimeout(() => setIsRefreshing(false), 500);
  };

  const handleSelectGame = (gameId: string) => {
    setActiveGame(gameId);
    setViewMode("play");
  };

  const saveScore = async (score: number) => {
    try {
      const docId = currentUser?.email || playerName;
      const monthStr = getMonthString();
      const docRef = doc(
        db,
        `games/${activeGame}/monthly_scores/${monthStr}/scores`,
        docId
      );
      const docSnap = await getDoc(docRef);

      if (docSnap.exists()) {
        const currentScore = docSnap.data().score;
        if (score <= currentScore) {
          fetchLeaderboard(activeGame);
          return;
        }
      }
      await setDoc(docRef, { playerName, score, timestamp: Date.now() });
      fetchLeaderboard(activeGame);
    } catch (e) {
      console.error("Save score error:", e);
    }
  };

  const getScoreFormat = (_gameId: string, val: number) => {
    return `${val.toLocaleString()}점`;
  };

  const myRankIndex = leaderboard.findIndex(
    (s) =>
      s.playerName === playerName ||
      (currentUser?.email && s.id === currentUser.email)
  );
  const myRecord = myRankIndex !== -1 ? leaderboard[myRankIndex] : null;

  const heavyGames = GAME_LIST.filter(
    (g) => g.category === "중장비 & 선체 건조"
  );
  const seaGames = GAME_LIST.filter(
    (g) => g.category === "도크 진수 & 시운전 작전"
  );

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-2 sm:p-3 lg:p-4 bg-slate-950/82 backdrop-blur-md animate-in fade-in duration-200">
      <div className="bg-slate-900 rounded-[22px] shadow-2xl w-full max-w-[98vw] 2xl:max-w-[1580px] xl:max-w-[1460px] lg:max-w-[1340px] flex flex-col lg:flex-row overflow-hidden border border-slate-700/80 h-[92vh] max-h-[840px] min-h-[560px] font-hd">
        {/* Left Navigation Sidebar with Illustrated Mini-Thumbnails */}
        <div className="w-full lg:w-56 xl:w-60 bg-[#0B1221] lg:border-r border-b lg:border-b-0 border-slate-800 p-2.5 flex flex-col shrink-0 lg:overflow-y-auto custom-scrollbar">
          <div className="flex justify-between items-center mb-2 lg:mb-3 px-1">
            <h2 className="text-[14px] lg:text-[15.5px] font-black text-white flex items-center gap-1.5 tracking-tight">
              <Building2 className="w-4 h-4 text-amber-400 shrink-0" />
              <span>HD현대삼호 아케이드</span>
            </h2>
            <button
              onClick={onClose}
              className="lg:hidden p-1.5 bg-slate-800 rounded-full text-slate-300 active:scale-95"
              title="닫기"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Lobby / Gallery Toggle Button */}
          <button
            onClick={() => setViewMode("lobby")}
            className={`mb-2 w-full px-2.5 py-2 rounded-[11px] font-bold text-[12px] flex items-center justify-between gap-2 transition-all cursor-pointer border ${
              viewMode === "lobby"
                ? "bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 border-amber-300/60 shadow-[0_4px_14px_rgba(245,158,11,0.3)]"
                : "bg-slate-800/80 text-slate-200 hover:bg-slate-800 border-slate-700/80"
            }`}
          >
            <span className="flex items-center gap-1.5 whitespace-nowrap">
              <LayoutGrid className="w-3.5 h-3.5" />
              전체 게임 로비
            </span>
            <span
              className={`text-[10px] font-black px-1.5 py-0.5 rounded-full tabular-nums ${
                viewMode === "lobby"
                  ? "bg-slate-950/20 text-slate-950"
                  : "bg-slate-700 text-amber-300"
              }`}
            >
              11종
            </span>
          </button>

          {/* Illustrated Game Selection Tabs */}
          <div className="flex flex-row lg:flex-col gap-1.5 mb-1 lg:mb-4 overflow-x-auto custom-scrollbar pb-1 lg:pb-0">
            <div className="hidden lg:block text-[10px] font-black text-slate-400 px-1.5 py-1 uppercase tracking-wider">
              중장비 & 선체 건조
            </div>
            {heavyGames.map((game) => (
              <GameTab
                key={game.id}
                game={game}
                isSelected={viewMode === "play" && activeGame === game.id}
                onClick={() => handleSelectGame(game.id)}
              />
            ))}

            <div className="hidden lg:block text-[10px] font-black text-slate-400 px-1.5 pt-2.5 pb-1 uppercase tracking-wider border-t border-slate-800 mt-1">
              도크 진수 & 시운전 작전
            </div>
            {seaGames.map((game) => (
              <GameTab
                key={game.id}
                game={game}
                isSelected={viewMode === "play" && activeGame === game.id}
                onClick={() => handleSelectGame(game.id)}
              />
            ))}
          </div>

          {/* Current Player Profile Footer */}
          <div className="mt-auto hidden lg:block bg-slate-900/90 p-2.5 rounded-[12px] border border-slate-800 shadow-sm">
            <div className="text-[10px] font-bold text-slate-400 mb-0.5">
              현재 플레이어
            </div>
            <div className="text-[13px] font-black text-white flex items-center justify-between gap-2">
              <span className="truncate">{playerName}</span>
              <span className="text-[9.5px] bg-blue-500/20 text-sky-300 border border-sky-500/30 px-1.5 py-0.5 rounded-full font-bold shrink-0">
                동반성장부
              </span>
            </div>
          </div>
        </div>

        {/* Center Main Stage: Either Illustrated 11-Game Arcade Lobby OR Active Game Stage */}
        <div className="flex-1 flex flex-col bg-slate-950 relative h-full min-h-0 min-w-0 overflow-hidden">
          {viewMode === "lobby" ? (
            <div className="flex-1 flex flex-col min-h-0 overflow-y-auto custom-scrollbar p-4 sm:p-5 lg:p-6 bg-gradient-to-b from-[#0C172B] via-[#091222] to-[#060C18]">
              {/* Featured Arcade Header Banner */}
              <div className="relative rounded-2xl overflow-hidden border border-slate-700/70 mb-5 shrink-0 min-h-[124px] flex items-end p-4 sm:p-5 shadow-xl">
                <div className="absolute inset-0 overflow-hidden">
                  <GameArtImage game={activeMeta} />
                </div>
                <div className="absolute inset-0 bg-gradient-to-r from-slate-950/92 via-slate-950/76 to-slate-950/38" />
                <div className="relative z-10 flex flex-col sm:flex-row sm:items-end justify-between gap-3 w-full">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <span className="text-[10.5px] font-black px-2 py-0.5 rounded bg-amber-400 text-slate-950">
                        HD현대삼호 아케이드
                      </span>
                      <span className="text-[11px] font-bold text-sky-300">
                        {activeMeta.category}
                      </span>
                    </div>
                    <h3 className="text-lg sm:text-xl font-black text-white tracking-tight truncate">
                      {activeMeta.title}
                    </h3>
                    <p className="text-xs sm:text-[13px] text-slate-200 font-medium mt-0.5 line-clamp-1">
                      {activeMeta.tagline}
                    </p>
                  </div>
                  <button
                    onClick={() => handleSelectGame(activeMeta.id)}
                    className="shrink-0 px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 hover:from-amber-300 hover:to-orange-400 text-slate-950 font-black text-xs sm:text-[13px] flex items-center justify-center gap-1.5 shadow-[0_6px_20px_rgba(245,158,11,0.35)] active:scale-95 transition-all cursor-pointer whitespace-nowrap"
                  >
                    <Play className="w-4 h-4 fill-slate-950" />
                    <span>바로 플레이</span>
                  </button>
                </div>
              </div>

              {/* Section 1: Heavy Equipment & Hull Construction */}
              <div className="mb-6">
                <div className="flex items-center justify-between mb-3 px-0.5">
                  <h4 className="text-xs sm:text-[13px] font-black text-amber-300 tracking-wide flex items-center gap-1.5">
                    <Anchor className="w-3.5 h-3.5" />
                    중장비 & 선체 건조 (5종)
                  </h4>
                  <span className="text-[11px] text-slate-400 font-semibold">
                    카드를 클릭해 바로 시작하세요
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3.5">
                  {heavyGames.map((game) => (
                    <LobbyGameCard
                      key={game.id}
                      game={game}
                      isHighlighted={activeGame === game.id}
                      onHover={() => setActiveGame(game.id)}
                      onPlay={() => handleSelectGame(game.id)}
                    />
                  ))}
                </div>
              </div>

              {/* Section 2: Dry Dock Launching & Sea Trial */}
              <div className="pb-2">
                <div className="flex items-center justify-between mb-3 px-0.5">
                  <h4 className="text-xs sm:text-[13px] font-black text-sky-300 tracking-wide flex items-center gap-1.5">
                    <Compass className="w-3.5 h-3.5" />
                    도크 진수 & 시운전 작전 (6종)
                  </h4>
                  <span className="text-[11px] text-slate-400 font-semibold">
                    월간 TOP 10 기록 자동 등록
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3.5">
                  {seaGames.map((game) => (
                    <LobbyGameCard
                      key={game.id}
                      game={game}
                      isHighlighted={activeGame === game.id}
                      onHover={() => setActiveGame(game.id)}
                      onPlay={() => handleSelectGame(game.id)}
                    />
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <>
              {/* Atmospheric Game Key-Art Backdrop Behind Playable Stage */}
              <div className="absolute inset-0 overflow-hidden pointer-events-none select-none z-0">
                <GameArtImage
                  game={activeMeta}
                  className="opacity-22 blur-[2px] scale-110"
                />
                <div className="absolute inset-0 bg-gradient-to-b from-slate-950/78 via-slate-950/86 to-slate-950/94" />
              </div>

              {/* Top Active Game Control Bar */}
              <div className="relative z-30 flex items-center justify-between gap-2 px-3 sm:px-4 py-2 bg-slate-950/88 backdrop-blur-md border-b border-slate-800/90 shrink-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  <button
                    onClick={() => setViewMode("lobby")}
                    className="px-2.5 py-1 rounded-lg bg-slate-800/90 hover:bg-slate-700 text-slate-200 text-[11px] font-bold flex items-center gap-1 border border-slate-700 transition-colors cursor-pointer shrink-0 whitespace-nowrap"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>전체 게임</span>
                  </button>
                  <div className="hidden sm:block w-10 h-6 rounded-md overflow-hidden border border-slate-700 shrink-0">
                    <GameArtImage game={activeMeta} />
                  </div>
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-xs sm:text-[13px] font-black text-amber-300 truncate">
                      {activeMeta.title}
                    </span>
                    <span className="hidden xl:inline text-[11px] font-medium text-slate-400 truncate">
                      · {activeMeta.tagline}
                    </span>
                  </div>
                </div>

                <div className="hidden sm:flex items-center gap-1.5 text-[11px] font-semibold text-slate-400 shrink-0 whitespace-nowrap">
                  <Trophy className="w-3.5 h-3.5 text-amber-400" />
                  <span>월간 랭킹 실시간 연동</span>
                </div>
              </div>

              {/* Live Playable Game Canvas Stage */}
              <div className="relative z-10 flex-1 p-0.5 sm:p-1.5 flex flex-col items-center justify-center h-full min-h-0 w-full overflow-hidden font-hd">
                {activeGame === "crane" && (
                  <CraneStackGame onFinish={saveScore} />
                )}
                {activeGame === "turnover" && (
                  <GoliathTurnoverGame onFinish={saveScore} />
                )}
                {activeGame === "welding" && (
                  <WeldingMasterGame onFinish={saveScore} />
                )}
                {activeGame === "pipe" && (
                  <EngineRoomPipeGame onFinish={saveScore} />
                )}
                {(activeGame === "bolting" || activeGame === "paint") && (
                  <HydraulicBoltingGame onFinish={saveScore} />
                )}
                {activeGame === "dockwater" && (
                  <DockWaterGame onFinish={saveScore} />
                )}
                {activeGame === "tugboat" && (
                  <TugboatPilotGame onFinish={saveScore} />
                )}
                {activeGame === "mooring" && (
                  <AnchorMooringGame onFinish={saveScore} />
                )}
                {activeGame === "propeller" && (
                  <PropellerTuneGame onFinish={saveScore} />
                )}
                {activeGame === "lnginspect" && (
                  <LNGTankInspectGame onFinish={saveScore} />
                )}
                {activeGame === "voyager" && (
                  <OceanRunnerGame onFinish={saveScore} />
                )}
              </div>
            </>
          )}
        </div>

        {/* Monthly Leaderboard Panel - Fixed & Always Visible on the Right */}
        <div className="w-full lg:w-72 xl:w-80 2xl:w-84 bg-[#0d1424] text-white flex flex-col shrink-0 border-t lg:border-t-0 lg:border-l border-slate-800 shadow-xl overflow-hidden">
          {/* Mobile Collapse Toggle Header */}
          <div className="lg:hidden flex items-center justify-between px-3 py-2 bg-slate-900 border-b border-slate-800">
            <button
              onClick={() => setIsMobileBoardOpen(!isMobileBoardOpen)}
              className="flex items-center gap-1.5 text-xs font-bold text-amber-400"
            >
              <Trophy className="w-4 h-4 fill-amber-400 text-amber-400" />
              <span>월간 랭킹 순위 ({new Date().getMonth() + 1}월)</span>
              {isMobileBoardOpen ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
            <button
              onClick={handleRefresh}
              disabled={loadingBoard || isRefreshing}
              className="p-1 hover:bg-slate-800 rounded text-slate-400 hover:text-white transition-colors"
              title="새로고침"
            >
              <RotateCw
                className={`w-3.5 h-3.5 ${
                  isRefreshing ? "animate-spin text-amber-400" : ""
                }`}
              />
            </button>
          </div>

          <div
            className={`flex-col flex-1 p-3 lg:p-4 min-h-0 overflow-hidden ${
              isMobileBoardOpen ? "flex" : "hidden lg:flex"
            }`}
          >
            {/* Active Game Illustrated Leaderboard Header Card */}
            <div className="relative rounded-xl overflow-hidden border border-slate-700/80 mb-2.5 p-3 shrink-0 shadow-md">
              <div className="absolute inset-0 overflow-hidden">
                <GameArtImage game={activeMeta} className="opacity-55" />
              </div>
              <div className="absolute inset-0 bg-gradient-to-r from-slate-950/92 via-slate-950/82 to-slate-950/65" />

              <div className="relative z-10 flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <div className="w-6 h-6 rounded-lg bg-amber-500/20 flex items-center justify-center border border-amber-400/40 shrink-0">
                      <Trophy className="w-3.5 h-3.5 text-amber-400" />
                    </div>
                    <h3 className="text-sm font-black text-white tracking-tight whitespace-nowrap">
                      월간 랭킹
                    </h3>
                    <span className="text-[11px] font-black text-amber-300 tabular-nums shrink-0">
                      {new Date().getMonth() + 1}월
                    </span>
                  </div>
                  <div className="text-[11.5px] font-bold text-slate-200 mt-1.5 flex items-center gap-1.5">
                    <span className="text-sky-300 truncate">
                      {activeMeta.title}
                    </span>
                    <span className="text-slate-500">·</span>
                    <span className="text-[10px] text-slate-300 shrink-0">
                      TOP 10
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    onClick={handleRefresh}
                    disabled={loadingBoard || isRefreshing}
                    className="p-1.5 bg-slate-900/85 hover:bg-slate-800 active:scale-95 rounded-lg text-slate-300 hover:text-amber-300 border border-slate-700 transition-all cursor-pointer"
                    title="랭킹 새로고침"
                  >
                    <RotateCw
                      className={`w-3.5 h-3.5 ${
                        isRefreshing ? "animate-spin text-amber-400" : ""
                      }`}
                    />
                  </button>
                  <button
                    onClick={onClose}
                    className="hidden lg:flex p-1.5 bg-slate-900/85 hover:bg-rose-500/25 hover:text-rose-200 active:scale-95 rounded-lg text-slate-300 border border-slate-700 transition-all cursor-pointer"
                    title="닫기"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>

            {/* Current Player Status Card */}
            <div className="mb-2.5 p-2.5 rounded-xl bg-gradient-to-r from-blue-950/60 to-slate-900/80 border border-blue-500/20 shadow-sm shrink-0">
              <div className="flex items-center justify-between text-[11px] mb-1">
                <span className="text-slate-400 font-bold flex items-center gap-1">
                  <Sparkles className="w-3 h-3 text-amber-400" />
                  내 이번 달 기록
                </span>
                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-blue-500/20 text-blue-300 truncate max-w-[110px]">
                  {playerName}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-xs font-black text-white">
                  {myRecord ? (
                    <span className="flex items-center gap-1 text-amber-300 tabular-nums">
                      {myRankIndex === 0 && (
                        <Crown className="w-3.5 h-3.5 text-amber-400" />
                      )}
                      {myRankIndex + 1}위
                    </span>
                  ) : (
                    <span className="text-slate-400 font-normal">미기록</span>
                  )}
                </span>
                <span className="text-xs font-black text-emerald-400 tabular-nums">
                  {myRecord
                    ? getScoreFormat(activeGame, myRecord.score)
                    : "게임 도전 대기"}
                </span>
              </div>
            </div>

            {/* Leaderboard List */}
            <div className="flex-1 overflow-y-auto no-scrollbar space-y-1.5 pr-0.5">
              {loadingBoard ? (
                <div className="text-xs text-slate-400 text-center py-10 flex flex-col items-center gap-2">
                  <RotateCw className="w-5 h-5 text-amber-400 animate-spin" />
                  <span>실시간 기록 불러오는 중...</span>
                </div>
              ) : leaderboard.length === 0 ? (
                <div className="text-xs text-slate-400 text-center py-10 flex flex-col items-center">
                  <Trophy className="w-8 h-8 text-slate-600 mb-2 stroke-1" />
                  <span className="font-bold text-slate-300">
                    이번 달 첫 랭커에 도전하세요!
                  </span>
                  <span className="text-[11px] text-slate-500 mt-1">
                    게임을 완료하면 점수가 자동 등록됩니다.
                  </span>
                </div>
              ) : (
                leaderboard.map((s, i) => {
                  const isMe =
                    s.playerName === playerName ||
                    (currentUser?.email && s.id === currentUser.email);
                  return (
                    <div
                      key={s.id}
                      className={`flex items-center justify-between px-2.5 py-2 rounded-xl transition-all border ${
                        isMe
                          ? "ring-1 ring-amber-400/50 bg-amber-500/10 border-amber-500/30"
                          : i === 0
                          ? "bg-gradient-to-r from-amber-500/15 to-amber-900/10 border-amber-500/30 text-amber-200"
                          : i === 1
                          ? "bg-slate-300/10 border-slate-300/20 text-slate-200"
                          : i === 2
                          ? "bg-amber-800/15 border-amber-700/25 text-amber-300"
                          : "bg-slate-900/40 border-slate-800 text-slate-300 hover:bg-slate-800/40"
                      }`}
                    >
                      <div className="flex items-center gap-2 overflow-hidden min-w-0">
                        <span
                          className={`font-black text-xs w-5 text-center shrink-0 tabular-nums ${
                            i === 0
                              ? "text-amber-400"
                              : i === 1
                              ? "text-slate-300"
                              : i === 2
                              ? "text-amber-600"
                              : "text-slate-500"
                          }`}
                        >
                          {i === 0
                            ? "🥇"
                            : i === 1
                            ? "🥈"
                            : i === 2
                            ? "🥉"
                            : `${i + 1}`}
                        </span>
                        <div className="flex flex-col min-w-0">
                          <div className="flex items-center gap-1">
                            <span
                              className={`text-xs font-bold truncate max-w-[95px] xl:max-w-[110px] ${
                                isMe
                                  ? "text-amber-300 font-black"
                                  : "text-slate-200"
                              }`}
                              title={displayPlayerName(s.playerName)}
                            >
                              {displayPlayerName(s.playerName)}
                            </span>
                            {isMe && (
                              <span className="text-[9px] bg-amber-400 text-slate-950 px-1 rounded font-black shrink-0">
                                나
                              </span>
                            )}
                          </div>
                          <span className="text-[9px] text-slate-500">
                            {displayPlayerName(s.playerName).length > 4
                              ? "HD현대삼호"
                              : "조선사업부"}
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-col items-end shrink-0 ml-1.5">
                        <span className="text-xs font-black text-emerald-400 tabular-nums">
                          {getScoreFormat(activeGame, s.score)}
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Bottom Info Banner */}
            <div className="mt-2.5 pt-2 border-t border-slate-800/80 text-[10px] text-slate-500 flex items-center justify-between shrink-0">
              <span className="truncate">매월 말일 24:00 마감</span>
              <span className="text-amber-400/80 font-bold shrink-0">
                동반성장 마일리지
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

const LobbyGameCard: React.FC<{
  game: GameVisualMeta;
  isHighlighted: boolean;
  onHover: () => void;
  onPlay: () => void;
}> = ({ game, isHighlighted, onHover, onPlay }) => {
  return (
    <div
      onMouseEnter={onHover}
      onClick={onPlay}
      className={`group rounded-2xl overflow-hidden bg-[#111B2E] border transition-all duration-300 cursor-pointer flex flex-col shadow-lg hover:-translate-y-0.5 ${
        isHighlighted
          ? "border-amber-400/75 ring-1 ring-amber-400/35 shadow-[0_10px_28px_rgba(245,158,11,0.18)]"
          : "border-slate-800 hover:border-slate-600"
      }`}
    >
      {/* Illustrated Key-Art Header */}
      <div className="relative h-32 sm:h-36 w-full overflow-hidden bg-slate-950">
        <GameArtImage game={game} hoverZoom />
        <div className="absolute inset-0 bg-gradient-to-t from-[#111B2E] via-slate-950/25 to-slate-950/35" />

        {/* Top Badges */}
        <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2 z-10">
          <span
            className={`text-[10px] font-black px-2 py-0.5 rounded-md border backdrop-blur-md ${game.badgeStyle}`}
          >
            {game.badge}
          </span>
          <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-slate-950/75 text-slate-200 border border-white/15 backdrop-blur-md">
            난이도 · {game.difficulty}
          </span>
        </div>

        {/* Bottom Icon + Play Indicator */}
        <div className="absolute bottom-2 left-2.5 right-2.5 flex items-center justify-between z-10">
          <div
            className="w-7 h-7 rounded-lg bg-slate-950/80 border border-white/15 backdrop-blur-md flex items-center justify-center shadow-sm"
            style={{ color: game.accentHex }}
          >
            {getGameIcon(game.id, "w-4 h-4")}
          </div>
          <span className="px-2.5 py-1 rounded-lg bg-amber-400 text-slate-950 font-black text-[10.5px] flex items-center gap-1 opacity-90 group-hover:opacity-100 group-hover:scale-105 transition-all shadow-md">
            <Play className="w-3 h-3 fill-slate-950" />
            플레이
          </span>
        </div>
      </div>

      {/* Crisp Text Body */}
      <div className="p-3 flex-1 flex flex-col justify-between bg-[#111B2E]">
        <div>
          <h5 className="text-[13.5px] font-black text-white group-hover:text-amber-300 transition-colors truncate">
            {game.title}
          </h5>
          <p className="text-[11.5px] text-slate-300/90 font-medium mt-1 leading-snug line-clamp-2">
            {game.tagline}
          </p>
        </div>
      </div>
    </div>
  );
};

const GameTab: React.FC<{
  game: GameVisualMeta;
  isSelected: boolean;
  onClick: () => void;
}> = ({ game, isSelected, onClick }) => {
  return (
    <button
      onClick={onClick}
      className={`shrink-0 whitespace-nowrap p-1.5 lg:w-full lg:text-left rounded-[11px] font-bold text-[12px] transition-all flex items-center gap-2 cursor-pointer border ${
        isSelected
          ? "bg-gradient-to-r from-[#003E8A] to-[#0B4FA8] text-white border-sky-400/50 shadow-[0_4px_14px_rgba(0,94,184,0.35)]"
          : "bg-slate-900/80 text-slate-300 hover:bg-slate-800/90 hover:text-white border-slate-800 active:scale-95"
      }`}
    >
      {/* Miniature Game Artwork Thumbnail */}
      <div
        className={`w-10 h-7 rounded-[7px] overflow-hidden shrink-0 border relative ${
          isSelected ? "border-amber-300/80" : "border-slate-700"
        }`}
      >
        <GameArtImage game={game} />
        <div className="absolute inset-0 bg-slate-950/15" />
      </div>

      <div className="flex flex-col min-w-0 flex-1 text-left">
        <span className="truncate text-[12px] leading-tight">{game.title}</span>
        <span
          className={`text-[9.5px] font-semibold truncate mt-0.5 ${
            isSelected ? "text-amber-300" : "text-slate-400"
          }`}
        >
          {game.badge}
        </span>
      </div>
    </button>
  );
};
