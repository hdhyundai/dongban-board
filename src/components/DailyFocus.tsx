import { useState } from "react";
import {
  Calendar as CalendarIcon,
  MapPin,
  Users,
  Briefcase,
  User,
  Bell,
  Star,
  Plus,
  CheckCircle2,
  Circle,
  FileText,
  Compass,
} from "lucide-react";
import { useAppStore } from "../store/useAppStore";
import { TEAMS, getHoliday } from "../lib/constants";
import { formatDateForInput, cn } from "../lib/utils";
import { resolveTaskStatus } from "../lib/reportTemplate";
import { WORKSPACE_ART } from "../lib/visualAssets";
import { Task } from "../types";
import { format } from "date-fns";

interface DailyFocusProps {
  filteredTasks: Task[];
  onOpenTaskModal: (date: Date) => void;
  onEditTask: (id: string) => void;
  onOpenReport?: () => void;
  isMobileOpen?: boolean;
  onCloseMobile?: () => void;
  onToggleMobile?: () => void;
}

export default function DailyFocus({
  filteredTasks,
  onOpenTaskModal,
  onEditTask,
  onOpenReport,
  isMobileOpen,
  onCloseMobile,
  onToggleMobile,
}: DailyFocusProps) {
  const { selectedDate, selectedTaskId } = useAppStore();
  const [canvasFailed, setCanvasFailed] = useState(false);
  const dateStr = formatDateForInput(selectedDate);
  const todayStr = format(new Date(), "yyyy-MM-dd");
  const currentHHMM = format(new Date(), "HH:mm");
  const isHol = getHoliday(dateStr);

  let dayTasks = filteredTasks
    .filter((t) => t.startDate <= dateStr && t.endDate >= dateStr)
    .sort((a, b) => a.startTime.localeCompare(b.startTime));

  if (selectedTaskId) {
    dayTasks = dayTasks.filter((t) => t.id === selectedTaskId);
  }

  return (
    <div
      className={cn(
        "fixed inset-x-0 bottom-0 z-40 bg-white rounded-t-[24px] shadow-[0_-4px_20px_rgba(0,0,0,0.15)] flex flex-col transition-transform duration-300 xl:translate-y-0 xl:relative xl:inset-auto xl:w-[380px] 2xl:w-[420px] xl:rounded-[28px] xl:shadow-[0_12px_36px_rgba(10,37,64,0.08)] xl:flex h-[60vh] xl:h-auto xl:max-h-[calc(100vh-6rem)] border border-[#D5E1EC] xl:mt-0 shrink-0 overflow-hidden",
        isMobileOpen ? "translate-y-0" : "translate-y-[calc(100%-64px)]",
      )}
    >
      <div
        className="w-full flex justify-center pt-3 pb-2 xl:hidden cursor-pointer active:bg-gray-50 rounded-t-[24px] bg-gradient-to-r from-[#F5FAFF] via-white to-[#F2F9F9]"
        onClick={onToggleMobile || onCloseMobile}
      >
        <div className="w-10 h-1.5 bg-slate-300 rounded-full"></div>
      </div>

      <div
        className="px-4 pb-4 sm:p-5 md:p-6 border-b border-[#DDE7F0] bg-gradient-to-r from-[#F5FAFF] via-white to-[#F2F9F9] flex justify-between items-center xl:items-start cursor-pointer xl:cursor-auto shrink-0"
        onClick={onToggleMobile || onCloseMobile}
      >
        <div>
          <h2 className="text-[16px] md:text-[20px] font-bold text-[#0F172A] mb-0.5 tracking-tight flex items-center gap-2">
            상세 일정{" "}
            <span className="text-[10px] text-[#007AFF] bg-[#007AFF]/10 px-2 py-0.5 rounded-full xl:hidden">
              위로 밀어서 열기
            </span>
          </h2>
          <p className="text-[13px] sm:text-[14px] font-bold text-[#475569] flex items-center tabular-nums">
            {selectedDate.getMonth() + 1}월 {selectedDate.getDate()}일{" "}
            {isHol && (
              <span className="ml-2 text-[#FF3B30] text-[11px] font-bold">
                ({isHol})
              </span>
            )}
          </p>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {onOpenReport && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                onOpenReport();
              }}
              className="px-2.5 py-1.5 bg-[#0A2540] hover:bg-[#13385e] text-white rounded-full text-[11.5px] font-bold flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shadow-xs"
              title="AI 보고서 초안 생성"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>AI 보고서</span>
            </button>
          )}
          <button
            onClick={(e) => {
              e.stopPropagation();
              onOpenTaskModal(selectedDate);
            }}
            className="p-1.5 sm:p-2 bg-white active:scale-95 hover:bg-[#EFF6FF] border border-[#CBD5E1] text-[#007AFF] rounded-full transition-colors cursor-pointer shadow-xs"
            title="새 일정 등록"
          >
            <Plus className="w-4 h-4 sm:w-5 sm:h-5" />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-3 md:p-4 space-y-2.5 bg-[#F6F9FC] rounded-b-[24px] xl:rounded-b-[28px] no-scrollbar relative">
        {/* Subtle Watercolor Horizon Background */}
        {!canvasFailed && (
          <img
            src={WORKSPACE_ART.maritimeCanvas}
            alt=""
            aria-hidden="true"
            referrerPolicy="no-referrer"
            onError={() => setCanvasFailed(true)}
            className="absolute inset-0 w-full h-full object-cover object-bottom opacity-60 pointer-events-none select-none z-0"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-b from-[#F8FAFD]/88 via-[#F8FAFD]/78 to-[#EEF5FB]/66 pointer-events-none z-0" />

        <div className="relative z-10 space-y-2.5 min-h-full flex flex-col">
          {dayTasks.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-[#64748B] py-12">
              <div className="w-14 h-14 rounded-2xl bg-white/90 border border-[#D8E5F2] shadow-sm flex items-center justify-center mb-3 text-[#005EB8]/70">
                <Compass className="w-7 h-7" />
              </div>
              <p className="font-bold text-[14.5px] text-[#334155]">등록된 일정이 없습니다</p>
              <p className="text-[12px] text-[#64748B] mt-1 font-medium">
                날짜를 더블클릭하거나 + 버튼으로 일정을 추가하세요
              </p>
            </div>
          ) : (
            dayTasks.map((t) => {
              const team = TEAMS.find((x) => x.id === t.teamId)!;
              const Icon =
                t.type === "notice"
                  ? Bell
                  : t.type === "section"
                    ? Users
                    : t.type === "department"
                      ? Briefcase
                      : User;
              const typeLabel =
                t.type === "notice"
                  ? "부서공지"
                  : t.type === "section"
                    ? "과단위"
                    : t.type === "department"
                      ? "부서단위"
                      : "개인별";

              return (
                <div
                  key={t.id}
                  onDoubleClick={() => onEditTask(t.id)}
                  className="bg-white/96 backdrop-blur-sm rounded-[14px] p-3 shadow-[0_2px_10px_rgba(10,37,64,0.05)] relative overflow-hidden border border-[#DCE6F0] select-none hover:shadow-[0_6px_18px_rgba(10,37,64,0.09)] hover:border-[#BFD3E8] transition-all cursor-pointer group"
                >
                  <div
                    className="absolute left-0 top-0 bottom-0 w-1.5"
                    style={{ backgroundColor: team.hex }}
                  ></div>
                  <div className="pl-2.5 flex flex-col gap-1.5">
                    {(() => {
                      const effectiveStatus = resolveTaskStatus(
                        t,
                        todayStr,
                        currentHHMM
                      );
                      const isCompleted = effectiveStatus === "completed";
                      return (
                        <div className="flex justify-between items-start gap-2">
                          <h4 className="font-bold text-[14px] leading-tight text-[#0F172A] flex items-center gap-1.5">
                            {t.title}{" "}
                            {t.isFocus && (
                              <Star className="w-3.5 h-3.5 text-[#FF9500] fill-[#FF9500] mb-px shrink-0" />
                            )}
                          </h4>
                          <div className="flex items-center gap-1 shrink-0">
                            <span
                              className={cn(
                                "text-[10.5px] font-bold px-1.5 py-0.5 rounded-[5px] border flex items-center gap-0.5 whitespace-nowrap",
                                isCompleted
                                  ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                  : "bg-blue-50 text-blue-700 border-blue-200"
                              )}
                            >
                              {isCompleted ? (
                                <CheckCircle2 className="w-3 h-3" />
                              ) : (
                                <Circle className="w-3 h-3" />
                              )}
                              {isCompleted ? "진행완료" : "진행예정"}
                            </span>
                            <span
                              className={`text-[10px] font-bold px-1.5 py-0.5 rounded-[5px] ${team.bg} ${team.text} border ${team.border} whitespace-nowrap`}
                            >
                              {team.name}
                            </span>
                          </div>
                        </div>
                      );
                    })()}
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[12px] font-bold text-[#475569]">
                      <span className="flex items-center gap-1 bg-[#F1F5F9] px-1.5 py-0.5 rounded-[5px] border border-[#E2E8F0] tabular-nums">
                        <CalendarIcon className="w-3 h-3 text-[#005EB8]" /> {t.startTime}
                        {t.endTime ? `~${t.endTime}` : ""}
                      </span>
                      {t.location && (
                        <span className="flex items-center gap-1">
                          <MapPin className="w-3 h-3 text-[#64748B]" /> {t.location}
                        </span>
                      )}
                      <span className="flex items-center gap-1 text-[#0F172A]">
                        <Icon className="w-3 h-3 text-[#475569]" />{" "}
                        {t.assignee || "-"}{" "}
                        <span className="font-medium text-[10px] text-[#64748B]">
                          ({typeLabel})
                        </span>
                      </span>
                    </div>
                    {t.description && (
                      <div className="mt-0.5 text-[12px] text-[#334155] bg-[#F8FAFC] px-2.5 py-2 rounded-[8px] leading-relaxed font-medium whitespace-pre-wrap border border-[#E2E8F0]">
                        {t.description}
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
