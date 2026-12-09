import { useState } from "react";
import Header from "./Header";
import Calendar from "./Calendar";
import DailyFocus from "./DailyFocus";
import TaskModal from "./Modals/TaskModal";
import AdminAuthModal from "./Modals/AdminAuthModal";
import AdminPanelModal from "./Modals/AdminPanelModal";
import GamesModal from "./Modals/GamesModal";
import AIReportModal from "./Modals/AIReportModal";
import { useAppStore } from "../store/useAppStore";
import { Sliders, Filter, Star } from "lucide-react";
import { TEAMS } from "../lib/constants";
import { formatShortDate } from "../lib/utils";
import { format } from "date-fns";
import { WORKSPACE_ART } from "../lib/visualAssets";

export default function Workspace() {
  const {
    filterTeam,
    setFilterTeam,
    searchQuery,
    tasks,
    setSelectedTaskId,
  } = useAppStore();
  const [showFilterMobile, setShowFilterMobile] = useState(false);
  const [isTaskModalOpen, setIsTaskModalOpen] = useState(false);
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [modalInitialDate, setModalInitialDate] = useState<Date>(new Date());
  const [isAdminAuthOpen, setIsAdminAuthOpen] = useState(false);
  const [isAdminPanelOpen, setIsAdminPanelOpen] = useState(false);
  const [isGamesModalOpen, setIsGamesModalOpen] = useState(false);
  const [isReportModalOpen, setIsReportModalOpen] = useState(false);
  const [isMobileScheduleOpen, setIsMobileScheduleOpen] = useState(false);
  const [bgFailed, setBgFailed] = useState(false);
  const [panelArtFailed, setPanelArtFailed] = useState(false);

  const filteredTasks = tasks.filter((task) => {
    const matchTeam = filterTeam === "all" || task.teamId === filterTeam;
    const searchLower = searchQuery.toLowerCase();
    const matchSearch =
      task.title.toLowerCase().includes(searchLower) ||
      task.assignee.toLowerCase().includes(searchLower);
    return matchTeam && matchSearch;
  });
  const curYM = format(new Date(), "yyyy-MM");
  const actualToday = format(new Date(), "yyyy-MM-dd");
  const focusTasks = filteredTasks
    .filter(
      (t) =>
        t.isFocus &&
        t.endDate >= actualToday &&
        (t.startDate.startsWith(curYM) || t.endDate.startsWith(curYM)),
    )
    .sort((a, b) => a.startDate.localeCompare(b.startDate));
  const handleOpenTaskModal = (date: Date = new Date()) => {
    setEditingTaskId(null);
    setModalInitialDate(date);
    setIsTaskModalOpen(true);
  };
  const handleEditTask = (id: string) => {
    setEditingTaskId(id);
    setIsTaskModalOpen(true);
  };
  return (
    <div className="flex-1 flex flex-col min-h-screen w-full relative bg-gradient-to-br from-[#E6EFF8] via-[#EFF5FA] to-[#E2ECF5]">
      {/* Fixed Scenic Shipyard Panorama Backdrop */}
      {!bgFailed && (
        <img
          src={WORKSPACE_ART.shipyardPanorama}
          alt=""
          aria-hidden="true"
          referrerPolicy="no-referrer"
          onError={() => setBgFailed(true)}
          className="fixed inset-0 w-full h-full object-cover object-center pointer-events-none select-none z-0"
        />
      )}
      <div className="fixed inset-0 bg-gradient-to-b from-[#EDF4FB]/76 via-[#F2F6FA]/78 to-[#E4EEF7]/84 backdrop-blur-[5px] pointer-events-none z-0" />

      <div className="relative z-10 flex flex-col flex-1 h-full w-full">
        <Header
          onNewTask={() => handleOpenTaskModal()}
          onOpenAdmin={() => setIsAdminAuthOpen(true)}
          onOpenGames={() => setIsGamesModalOpen(true)}
          onOpenReport={() => setIsReportModalOpen(true)}
        />
        <main className="flex-1 p-0 sm:p-4 md:p-6 lg:p-8 flex flex-col xl:flex-row gap-0 sm:gap-6 max-w-[1800px] mx-auto w-full h-full min-h-0 relative bg-white sm:bg-transparent">
          <div className="flex-1 flex flex-col gap-0 sm:gap-6 min-w-0 min-h-0">
            {/* Filter & Monthly Focus Panel with Subtle Maritime Canvas Backdrop */}
            <div className="relative overflow-hidden bg-white rounded-none sm:rounded-[28px] sm:shadow-[0_10px_30px_rgba(10,37,64,0.08)] flex flex-col shrink-0 transition-all border-b sm:border border-[#D5E1EC] border-x-0 sm:border-x">
              {!panelArtFailed && (
                <img
                  src={WORKSPACE_ART.maritimeCanvas}
                  alt=""
                  aria-hidden="true"
                  referrerPolicy="no-referrer"
                  onError={() => setPanelArtFailed(true)}
                  className="absolute inset-0 w-full h-full object-cover object-bottom opacity-60 pointer-events-none select-none z-0"
                />
              )}
              <div className="absolute inset-0 bg-gradient-to-r from-white/92 via-white/88 to-white/82 pointer-events-none z-0" />

              <button
                onClick={() => setShowFilterMobile(!showFilterMobile)}
                className="relative z-10 xl:hidden w-full flex items-center justify-between px-4 py-3 text-[13px] font-bold text-[#334155] bg-[#F4F8FC]/90 active:bg-gray-100 transition-colors"
              >
                <span className="flex items-center gap-1.5">
                  <Sliders className="w-4 h-4 text-[#007AFF]" /> 파트 필터 및
                  포커스 업무
                </span>
              </button>
              <div
                className={`relative z-10 ${showFilterMobile ? "flex" : "hidden"} xl:flex flex-col lg:flex-row gap-6 lg:gap-8 p-4 sm:p-5 md:p-6`}
              >
                <div className="lg:w-2/5 flex flex-col gap-3">
                  <h3 className="text-[13px] font-bold text-[#1E293B] flex items-center gap-1.5 uppercase tracking-wider pl-1">
                    <Filter className="w-3.5 h-3.5 text-[#005EB8]" /> 파트 필터링
                  </h3>
                  <div className="bg-[#E6EEF6]/90 border border-[#D5E1EC] p-1.5 rounded-[16px] flex flex-col gap-1.5 w-full">
                    {/* Row 1: 전체, 담당임원, 부서장 (각 1/3 폭) */}
                    <div className="grid grid-cols-3 gap-1.5 w-full">
                      <button
                        onClick={() => setFilterTeam("all")}
                        className={`w-full py-2 px-1 rounded-[12px] text-[12.5px] sm:text-[13px] md:text-[14px] font-bold border text-center truncate transition-all cursor-pointer ${filterTeam === "all" ? "bg-white text-[#0A2540] border-[#CBD5E1] shadow-sm ring-1 ring-[#005EB8]/10" : "text-[#475569] border-transparent active:scale-95 hover:bg-white/70"}`}
                      >
                        전체
                      </button>
                      {TEAMS.filter((t) => t.id === "t5" || t.id === "t6").map((team) => (
                        <button
                          key={team.id}
                          onClick={() => setFilterTeam(team.id)}
                          className={`w-full py-2 px-1 rounded-[12px] text-[12.5px] sm:text-[13px] md:text-[14px] font-bold border text-center truncate transition-all cursor-pointer ${filterTeam === team.id ? "bg-white text-[#0A2540] border-[#CBD5E1] shadow-sm ring-1 ring-[#005EB8]/10" : "text-[#475569] border-transparent active:scale-95 hover:bg-white/70"}`}
                        >
                          {team.name}
                        </button>
                      ))}
                    </div>

                    {/* Row 2: 기획과, 지원과, 인력지원과, 협력과 (각 1/4 폭) */}
                    <div className="grid grid-cols-4 gap-1.5 w-full">
                      {TEAMS.filter((t) => ["t1", "t2", "t3", "t4"].includes(t.id)).map((team) => (
                        <button
                          key={team.id}
                          onClick={() => setFilterTeam(team.id)}
                          className={`w-full py-2 px-0.5 sm:px-1 rounded-[12px] text-[11px] sm:text-[12px] md:text-[13px] font-bold border text-center truncate transition-all cursor-pointer ${filterTeam === team.id ? "bg-white text-[#0A2540] border-[#CBD5E1] shadow-sm ring-1 ring-[#005EB8]/10" : "text-[#475569] border-transparent active:scale-95 hover:bg-white/70"}`}
                        >
                          {team.name}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
                <div className="lg:w-3/5 flex flex-col gap-3 lg:border-l border-[#D8E3EE] lg:pl-8">
                  <h3 className="text-[13px] font-bold text-[#1E293B] flex items-center gap-1.5 uppercase tracking-wider pl-1">
                    <Star className="w-3.5 h-3.5 text-[#FF9500] fill-[#FF9500]" /> 이달의
                    포커스 업무
                  </h3>
                  <div className="flex flex-wrap gap-2 overflow-y-auto max-h-[100px] no-scrollbar">
                    {focusTasks.length === 0 ? (
                      <span className="text-[13px] text-[#64748B] font-semibold bg-white/80 px-3 py-1.5 rounded-[10px] border border-[#E2E8F0]">
                        등록된 포커스 업무가 없습니다.
                      </span>
                    ) : (
                      focusTasks.map((t) => {
                        const team = TEAMS.find((x) => x.id === t.teamId) || {
                          hex: "#000",
                        };
                        return (
                          <div
                            key={t.id}
                            onClick={() => setSelectedTaskId(t.id)}
                            className="cursor-pointer px-3 py-1.5 rounded-[12px] text-[12px] flex items-center gap-2 bg-white/95 border border-[#D5E1EC] shadow-xs active:scale-95 hover:bg-white hover:border-[#007AFF]/50 transition-all"
                          >
                            <span className="font-bold text-[#334155] bg-[#EFF4FA] px-1.5 py-0.5 rounded tabular-nums">
                              {formatShortDate(t.startDate)}
                            </span>
                            <div
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: team.hex }}
                            ></div>
                            <span className="font-bold text-[#0F172A] truncate max-w-[140px]">
                              {t.title}
                            </span>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>
            </div>
            <Calendar
              filteredTasks={filteredTasks}
              onOpenTaskModal={handleOpenTaskModal}
              onEditTask={handleEditTask}
            />
          </div>
          <DailyFocus
            filteredTasks={filteredTasks}
            onOpenTaskModal={handleOpenTaskModal}
            onEditTask={handleEditTask}
            onOpenReport={() => setIsReportModalOpen(true)}
            isMobileOpen={isMobileScheduleOpen}
            onCloseMobile={() => setIsMobileScheduleOpen(false)}
            onToggleMobile={() =>
              setIsMobileScheduleOpen(!isMobileScheduleOpen)
            }
          />{" "}
        </main>{" "}
        {isTaskModalOpen && (
          <TaskModal
            isOpen={isTaskModalOpen}
            onClose={() => setIsTaskModalOpen(false)}
            taskId={editingTaskId}
            initialDate={modalInitialDate}
          />
        )}{" "}
        {isAdminAuthOpen && (
          <AdminAuthModal
            onClose={() => setIsAdminAuthOpen(false)}
            onSuccess={() => {
              setIsAdminAuthOpen(false);
              setIsAdminPanelOpen(true);
            }}
          />
        )}{" "}
        {isAdminPanelOpen && (
          <AdminPanelModal onClose={() => setIsAdminPanelOpen(false)} />
        )}{" "}
        {isGamesModalOpen && (
          <GamesModal onClose={() => setIsGamesModalOpen(false)} />
        )}{" "}
        {isReportModalOpen && (
          <AIReportModal onClose={() => setIsReportModalOpen(false)} />
        )}{" "}
      </div>{" "}
    </div>
  );
}
