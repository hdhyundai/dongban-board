import { useMemo, useState, useRef, useEffect } from "react";
import {
  format,
  addMonths,
  subMonths,
  getDaysInMonth,
  startOfMonth,
  getDay,
} from "date-fns";
import {
  ChevronLeft,
  ChevronRight,
  X,
  Gift,
  MessageSquare,
} from "lucide-react";
import { useAppStore } from "../store/useAppStore";
import { TEAMS, HOLIDAYS, getHoliday } from "../lib/constants";
import {
  cn,
  formatDateForInput,
  isSameDate,
  getBirthdayThisYear,
} from "../lib/utils";
import { Task } from "../types";
import { WORKSPACE_ART } from "../lib/visualAssets";
interface CalendarProps {
  filteredTasks: Task[];
  onOpenTaskModal: (date: Date) => void;
  onEditTask: (id: string) => void;
  onDateClick?: () => void;
}
export default function Calendar({
  filteredTasks,
  onOpenTaskModal,
  onEditTask,
  onDateClick,
}: CalendarProps) {
  const { selectedDate, setSelectedDate, members, addToast } = useAppStore();
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [showBirthdayModal, setShowBirthdayModal] = useState(false);
  const [moreTasksDate, setMoreTasksDate] = useState<Date | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [hideNames, setHideNames] = useState(false);
  const [canvasFailed, setCanvasFailed] = useState(false);
  const year = currentMonth.getFullYear();
  const month = currentMonth.getMonth();
  const handlePrevMonth = () => setCurrentMonth(subMonths(currentMonth, 1));
  const handleNextMonth = () => setCurrentMonth(addMonths(currentMonth, 1));
  const handleToday = () => {
    setCurrentMonth(new Date());
    setSelectedDate(new Date());
  };
  const daysInMonth = getDaysInMonth(currentMonth);
  const firstDay = getDay(startOfMonth(currentMonth));
  const currentMonthBirthdays = useMemo(() => {
    return members
      .filter((b) => {
        const bday = getBirthdayThisYear(b, year);
        return bday.month === month + 1;
      })
      .sort(
        (a, b) =>
          getBirthdayThisYear(a, year).day - getBirthdayThisYear(b, year).day,
      );
  }, [members, month, year]);
  useEffect(() => {
    if (!containerRef.current) return;
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        /* Calculate the required width based on number of birthdays */
        const namesCount = currentMonthBirthdays.length;
        const columns = namesCount > 3 ? 2 : namesCount;
        const requiredWidth = 160 + columns * 110;
        if (entry.target.clientWidth < requiredWidth) {
          setHideNames(true);
        } else {
          setHideNames(false);
        }
      }
    });
    observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, [currentMonthBirthdays.length]);
  const renderCells = () => {
    const cells = [];
    const todayStr = formatDateForInput(new Date());
    const daysInPrevMonth = getDaysInMonth(subMonths(currentMonth, 1));

    for (let i = 0; i < 42; i++) {
      const dayNum = i - firstDay + 1;
      const isCurrentMonth = dayNum > 0 && dayNum <= daysInMonth;
      const cellDate = isCurrentMonth ? new Date(year, month, dayNum) : null;
      const cellDateStr = cellDate ? formatDateForInput(cellDate) : "";
      const isSelected = isSameDate(cellDate, selectedDate);
      const holidayName = isCurrentMonth ? getHoliday(cellDateStr) : null;
      const isRed = isCurrentMonth && (i % 7 === 0 || holidayName);
      const isSat = i % 7 === 6;
      const dayTasks = isCurrentMonth
        ? filteredTasks
            .filter(
              (t) => t.startDate <= cellDateStr && t.endDate >= cellDateStr,
            )
            .sort((a, b) => a.startTime.localeCompare(b.startTime))
        : [];

      let otherMonthDay = 0;
      if (dayNum <= 0) {
        otherMonthDay = daysInPrevMonth + dayNum;
      } else if (dayNum > daysInMonth) {
        otherMonthDay = dayNum - daysInMonth;
      }

      cells.push(
        <div
          key={i}
          onClick={() => {
            if (isCurrentMonth) {
              setSelectedDate(cellDate);
              if (window.innerWidth <= 1024 && dayTasks.length > 0) {
                setMoreTasksDate(cellDate);
              }
              onDateClick?.();
            }
          }}
          onDoubleClick={() => isCurrentMonth && onOpenTaskModal(cellDate)}
          className={cn(
            "relative border-r border-b border-[#DDE6F0]/90 transition-colors p-0.5 sm:p-1.5 flex flex-col h-full overflow-hidden",
            isCurrentMonth
              ? "bg-white/74 active:scale-[0.99] hover:bg-white/94 cursor-pointer"
              : "bg-[#F3F7FB]/74 text-black/15",
            isSelected &&
              isCurrentMonth &&
              "ring-2 ring-inset ring-[#007AFF] z-10 bg-[#EAF4FF]/88 rounded-[4px]",
          )}
        >
          {" "}
          {isCurrentMonth ? (
            <>
              {" "}
              <div className="absolute top-1 sm:top-1.5 left-1 sm:left-1.5 z-10 flex flex-col items-center w-5 sm:w-6 pointer-events-none">
                {" "}
                <span
                  className={cn(
                    "w-5 h-5 sm:w-6 sm:h-6 flex items-center justify-center font-bold text-[11px] sm:text-[12px] shrink-0",
                    cellDateStr === todayStr
                      ? "bg-[#007AFF] rounded-full shadow-md text-white"
                      : isRed
                        ? "text-[#FF3B30]"
                        : isSat
                          ? "text-[#007AFF]"
                          : "text-[#1D1D1F] ",
                  )}
                >
                  {" "}
                  {dayNum}{" "}
                </span>{" "}
                {holidayName && (() => {
                  const cleanName = holidayName.replace(/\s+/g, "");
                  const len = cleanName.length;
                  const spanClass =
                    len >= 5
                      ? "text-[8px] sm:text-[9px] -my-[2px] sm:-my-[1.5px]"
                      : len >= 4
                        ? "text-[8.5px] sm:text-[9.5px] -my-[1.5px] sm:-my-[1px]"
                        : "text-[9px] sm:text-[10px] -my-[1px] sm:-my-[0.5px]";
                  return (
                    <div
                      className="mt-[-2px] font-black text-[#FF3B30] select-none flex flex-col items-center justify-start tracking-tighter"
                      title={holidayName}
                    >
                      {cleanName.split("").map((char, charIdx) => (
                        <span key={charIdx} className={cn("block leading-none", spanClass)}>
                          {char}
                        </span>
                      ))}
                    </div>
                  );
                })()}
              </div>{" "}
              <div className="flex items-start w-full h-full relative z-20 pt-[2px]">
                {" "}
                <div className="w-[20px] sm:w-[26px] shrink-0"></div>{" "}
                <div className="flex flex-col gap-0.5 sm:gap-1 flex-1 min-w-0">
                  {" "}
                  {dayTasks.slice(0, 4).map((t, idx) => {
                    const team = TEAMS.find((x) => x.id === t.teamId)!;
                    if (idx === 3 && dayTasks.length > 4) {
                      return (
                        <div
                          key={`more-${idx}`}
                          className="flex items-center gap-1 w-full"
                        >
                          {" "}
                          <div
                            onDoubleClick={(e) => {
                              e.stopPropagation();
                              onEditTask(t.id);
                            }}
                            className={cn(
                              "flex-1 min-w-0 bg-white rounded-[4px] shadow-sm border px-1 py-0 sm:px-1.5 sm:py-0.5 text-[9px] sm:text-[11px] font-bold truncate leading-tight cursor-pointer",
                              team.border,
                              team.bg,
                              team.text,
                            )}
                          >
                            {" "}
                            {t.title}{" "}
                          </div>{" "}
                          <div
                            onClick={(e) => {
                              e.stopPropagation();
                              setMoreTasksDate(cellDate);
                            }}
                            className="shrink-0 bg-white border border-gray-300 px-1.5 py-0.5 rounded-[4px] text-[9px] font-bold text-center text-[#48484A] shadow-sm cursor-pointer hover:bg-gray-50"
                          >
                            {" "}
                            +{dayTasks.length - 4}{" "}
                          </div>{" "}
                        </div>
                      );
                    }
                    return (
                      <div
                        key={t.id || `t-${idx}`}
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          onEditTask(t.id);
                        }}
                        className={cn(
                          "w-full bg-white rounded-[4px] shadow-sm border px-1 py-0 sm:px-1.5 sm:py-0.5 text-[9px] sm:text-[11px] font-bold truncate leading-tight hover:opacity-80 transition-opacity cursor-pointer",
                          team?.border,
                          team?.bg,
                          team?.text,
                        )}
                      >
                        {" "}
                        {t.title}{" "}
                      </div>
                    );
                  })}{" "}
                </div>{" "}
              </div>{" "}
            </>
          ) : (
            <div className="absolute top-1 sm:top-1.5 left-1 sm:left-1.5 z-10">
              <span className="w-5 h-5 sm:w-6 sm:h-6 flex items-center justify-center font-bold text-[11px] sm:text-[12px] text-gray-300 select-none">
                {otherMonthDay}
              </span>
            </div>
          )}{" "}
        </div>,
      );
    }
    return cells;
  };
  return (
    <div className="bg-white rounded-none sm:rounded-[28px] sm:shadow-[0_12px_36px_rgba(10,37,64,0.08)] flex-1 flex flex-col overflow-hidden min-h-0 border-b sm:border border-[#D5E1EC] border-x-0">
      <div className="relative flex flex-col md:flex-row items-center justify-between px-3 sm:px-4 md:px-5 border-b border-[#DDE7F0] h-[58px] shrink-0 bg-gradient-to-r from-[#F5FAFF] via-white to-[#F2F9F9]">
        <div
          ref={containerRef}
          className="flex justify-start items-center gap-2 sm:gap-3 min-w-0 order-2 md:order-1 w-full md:w-auto overflow-hidden z-10"
        >
          <button
            onClick={handleToday}
            className="hidden md:block w-[59px] shrink-0 px-3 py-1.5 sm:px-4 sm:py-2 text-[13px] sm:text-[14px] font-bold text-[#1D1D1F] bg-[#E5E5EA] active:scale-95 hover:bg-gray-300 border border-gray-300 rounded-[8px] sm:rounded-[10px] transition-colors cursor-pointer"
          >
            오늘
          </button>
          {currentMonthBirthdays.length > 0 && (
            <>
              <button
                onClick={() => setShowBirthdayModal(true)}
                className="hidden md:flex h-[39px] items-center gap-1.5 text-[12.5px] font-extrabold text-[#0D9488] bg-[#0D9488]/10 px-3 rounded-[8px] border border-[#0D9488]/20 transition-colors active:scale-95 hover:bg-[#0D9488]/20 text-left min-w-0 cursor-pointer"
              >
                <span className="shrink-0">🎂 생일자</span>
                <div
                  className={`hidden md:grid gap-x-2 ${currentMonthBirthdays.length > 3 ? "gap-y-0.5" : "gap-y-1"} ml-1 ${hideNames ? "!hidden" : ""}`}
                  style={{
                    gridTemplateColumns:
                      currentMonthBirthdays.length === 4
                        ? "repeat(2, 1fr)"
                        : `repeat(${Math.min(currentMonthBirthdays.length, 3)}, 1fr)`,
                  }}
                >
                  {currentMonthBirthdays.map((b, b_idx) => (
                    <span
                      key={b.id || `b-${b_idx}`}
                      className={`whitespace-nowrap ${currentMonthBirthdays.length > 3 ? "text-[11px] leading-[14px]" : "leading-normal"}`}
                    >
                      {b.name} {b.title}
                      {b.isLunar ? "(음)" : ""}(
                      {getBirthdayThisYear(b, year).day}일)
                    </span>
                  ))}
                </div>
              </button>
            </>
          )}
        </div>
        <div className="flex items-center justify-between md:justify-center md:absolute md:left-1/2 md:-translate-x-1/2 md:top-1/2 md:-translate-y-1/2 shrink-0 order-1 md:order-2 w-full md:w-auto px-1 z-20">
          <div className="flex justify-start flex-1 basis-0 md:hidden">
            <button
              onClick={handleToday}
              className="w-[59px] shrink-0 px-3 py-1.5 text-[13px] font-bold text-[#1D1D1F] bg-[#E5E5EA] active:scale-95 hover:bg-gray-300 border border-gray-300 rounded-[8px] transition-colors"
            >
              오늘
            </button>
          </div>
          <div className="flex items-center justify-center gap-0.5 sm:gap-1 shrink-0">
            <button
              onClick={handlePrevMonth}
              className="p-1 sm:p-1.5 active:scale-95 hover:bg-gray-100 rounded-full transition-colors text-[#48484A] hover:text-[#1D1D1F] cursor-pointer"
              title="이전 달"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <h2 className="text-[17px] sm:text-[20px] md:text-[21px] font-bold text-[#1D1D1F] tracking-tight text-center whitespace-nowrap px-1 sm:px-1.5">
              {format(currentMonth, "yyyy년 M월")}
            </h2>
            <button
              onClick={handleNextMonth}
              className="p-1 sm:p-1.5 active:scale-95 hover:bg-gray-100 rounded-full transition-colors text-[#48484A] hover:text-[#1D1D1F] cursor-pointer"
              title="다음 달"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>
          <div className="flex justify-end flex-1 basis-0 md:hidden">
            {currentMonthBirthdays.length > 0 && (
              <button
                onClick={() => setShowBirthdayModal(true)}
                className="h-[36px] flex items-center justify-center gap-1 text-[12.5px] font-extrabold text-[#0D9488] bg-[#0D9488]/10 rounded-[8px] border border-[#0D9488]/20 transition-colors active:scale-95 hover:bg-[#0D9488]/20 text-left shrink-0"
                style={{ width: "63.375px" }}
              >
                <span className="shrink-0">🎂 생일자</span>
              </button>
            )}
          </div>
        </div>
        <div className="hidden md:flex items-center justify-end gap-1 sm:gap-1.5 lg:gap-2 xl:gap-2.5 order-3 shrink-0 flex-nowrap whitespace-nowrap min-w-max z-10">
          {TEAMS.filter((t) => t.id !== "t_notice").map((team) => (
            <span
              key={team.id}
              className="inline-flex items-center gap-1 sm:gap-1.5 text-[10.5px] lg:text-[11px] xl:text-[12px] font-bold text-[#48484A] whitespace-nowrap shrink-0 select-none hover:opacity-85 transition-opacity"
            >
              <span
                className="w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full shrink-0 shadow-xs"
                style={{ backgroundColor: team.hex }}
              />
              <span className="whitespace-nowrap">{team.name}</span>
            </span>
          ))}
        </div>
      </div>{" "}
      <div className="grid grid-cols-7 border-b border-[#DDE7F0] shrink-0 bg-[#F2F6FA]/95">
        {["일", "월", "화", "수", "목", "금", "토"].map((day, i) => (
          <div
            key={day}
            className={cn(
              "text-center py-1.5 sm:py-2.5 text-[11px] sm:text-[12px] font-bold",
              i === 0
                ? "text-[#FF3B30]"
                : i === 6
                  ? "text-[#007AFF]"
                  : "text-[#334155]",
            )}
          >
            {day}
          </div>
        ))}
      </div>
      <div className="flex-1 overflow-y-auto min-h-0 bg-white no-scrollbar relative">
        {/* Subtle High-Key Watercolor Horizon & Maritime Compass Backdrop */}
        {!canvasFailed && (
          <img
            src={WORKSPACE_ART.maritimeCanvas}
            alt=""
            aria-hidden="true"
            referrerPolicy="no-referrer"
            onError={() => setCanvasFailed(true)}
            className="absolute inset-0 w-full h-full object-cover object-bottom opacity-65 pointer-events-none select-none z-0"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-b from-white/70 via-white/55 to-white/40 pointer-events-none z-0" />
        <div className="relative z-10 grid grid-cols-7 grid-rows-6 h-full min-h-[60vh] sm:min-h-[500px] md:min-h-[600px] xl:min-h-[650px] border-l border-t border-[#DDE6F0]/90">
          {renderCells()}
        </div>
      </div>
      {moreTasksDate && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-transparent"
          onClick={() => setMoreTasksDate(null)}
        >
          {" "}
          <div
            className="bg-white rounded-[16px] shadow-[0_10px_40px_rgba(0,0,0,0.2)] border border-gray-200 w-64 max-h-[350px] overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {" "}
            <div className="px-4 py-3 flex items-center justify-between">
              {" "}
              <h3 className="text-[14px] font-bold text-[#1D1D1F] ">
                {" "}
                {format(moreTasksDate, "M월 d일")} 일정{" "}
              </h3>{" "}
              <button
                onClick={() => setMoreTasksDate(null)}
                className="text-gray-400 hover:text-gray-600 transition-colors"
              >
                {" "}
                <X className="w-4 h-4" />{" "}
              </button>{" "}
            </div>{" "}
            <div className="flex-1 flex flex-col gap-2 p-3 overflow-y-auto overscroll-contain no-scrollbar">
              {" "}
              {filteredTasks
                .filter(
                  (t) =>
                    t.startDate <= formatDateForInput(moreTasksDate) &&
                    t.endDate >= formatDateForInput(moreTasksDate),
                )
                .sort((a, b) => a.startTime.localeCompare(b.startTime))
                .map((t) => {
                  const team = TEAMS.find((x) => x.id === t.teamId) || TEAMS[0];
                  return (
                    <div
                      key={t.id}
                      onClick={() => {
                        setMoreTasksDate(null);
                        onEditTask(t.id);
                      }}
                      className={cn(
                        "flex flex-col px-2 py-1.5 rounded-[8px] border cursor-pointer hover:opacity-80 active:scale-95 transition-all",
                        team.border,
                        team.bg,
                      )}
                    >
                      {" "}
                      <div className="flex justify-between items-center mb-0.5">
                        {" "}
                        <span
                          className={cn(
                            "text-[9px] font-bold px-1.5 py-0.5 bg-white/60 rounded border whitespace-nowrap",
                            team.text,
                          )}
                        >
                          {team.name}
                        </span>{" "}
                        <span className="text-[10px] text-[#48484A] font-bold">
                          {t.startTime}
                        </span>{" "}
                      </div>{" "}
                      <div
                        className={cn(
                          "text-[12px] font-bold text-[#1D1D1F] truncate",
                          team.text,
                        )}
                      >
                        {t.title}
                      </div>{" "}
                    </div>
                  );
                })}{" "}
            </div>{" "}
          </div>{" "}
        </div>
      )}{" "}
      {showBirthdayModal && currentMonthBirthdays.length > 0 && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm animate-in fade-in duration-200">
          {" "}
          <div className="bg-white rounded-[24px] shadow-xl w-full max-w-sm overflow-hidden flex flex-col">
            {" "}
            <div className="p-5 border-b border-gray-100 flex items-center justify-between bg-gray-50">
              {" "}
              <h3 className="text-[18px] font-bold text-[#1D1D1F] flex items-center gap-2">
                {" "}
                🎂 {format(currentMonth, "M월")} 생일자 명단{" "}
              </h3>{" "}
              <button
                onClick={() => setShowBirthdayModal(false)}
                className="p-2 -mr-2 bg-gray-200/50 active:scale-95 hover:bg-gray-200 rounded-full text-gray-500 transition-colors"
              >
                {" "}
                <X className="w-4 h-4" />{" "}
              </button>{" "}
            </div>{" "}
            <div className="p-5 flex flex-col gap-3 max-h-[60vh] overflow-y-auto">
              {" "}
              {currentMonthBirthdays.map((b, b_idx) => {
                const bd = getBirthdayThisYear(b, year);
                const today = new Date();
                const todayDate = new Date(
                  today.getFullYear(),
                  today.getMonth(),
                  today.getDate(),
                );
                const bdayDate = new Date(year, bd.month - 1, bd.day);
                const diffTime = todayDate.getTime() - bdayDate.getTime();
                const diffDays = Math.floor(
                  Math.abs(diffTime / (1000 * 60 * 60 * 24)),
                );
                const canSend = diffDays <= 3;
                return (
                  <div
                    key={b.id || `b2-${b_idx}`}
                    className="flex flex-col gap-2 p-3 bg-teal-50/50 rounded-[12px] border border-teal-100/50"
                  >
                    {" "}
                    <div className="flex justify-between items-center mb-0.5">
                      {" "}
                      <span className="font-bold text-[#1D1D1F] text-[15px]">
                        {b.name} {b.title}
                      </span>{" "}
                      <span className="text-[13px] font-bold text-teal-700 bg-teal-100 px-2 py-1 rounded-[6px]">
                        {" "}
                        {bd.month}월 {bd.day}일 {b.isLunar ? "(음)" : ""}{" "}
                      </span>{" "}
                    </div>{" "}
                    <div className="flex gap-2 mt-1">
                      {" "}
                      <button
                        disabled={!canSend}
                        onClick={async () => {
                          if (!canSend) return;
                          addToast(
                            `${b.name}님에게 생일 축하 메일을 발송 중입니다...`,
                          );
                          try {
                            const res = await fetch("/api/send-email", {
                              method: "POST",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({
                                to: b.email,
                                subject: "🎉 생일을 진심으로 축하합니다!",
                                html: `<p>${b.name} ${b.title}님,</p><p>생일을 진심으로 축하합니다! 🎉<br/>항상 건강하시고 행복한 하루 보내시길 바랍니다.</p>`,
                              }),
                            });
                            if (res.ok) {
                              addToast(
                                `${b.name}님에게 생일 축하 메일을 발송했습니다!`,
                              );
                            } else {
                              addToast(
                                "메일 발송에 실패했습니다. 설정을 확인해주세요.",
                              );
                            }
                          } catch (e) {
                            addToast("메일 발송에 실패했습니다.");
                          }
                        }}
                        className={`flex-1 py-1.5 flex justify-center items-center gap-1.5 bg-white text-teal-700 text-[12px] font-bold rounded-[8px] border border-teal-100 transition-colors ${canSend ? "hover:bg-teal-50 active:scale-95 cursor-pointer" : "opacity-50 cursor-not-allowed"}`}
                      >
                        {" "}
                        <MessageSquare className="w-3.5 h-3.5" /> 메일
                        보내기{" "}
                      </button>{" "}
                      <button
                        disabled={!canSend}
                        onClick={async () => {
                          if (!canSend) return;
                          addToast(
                            `${b.name}님에게 생일 선물(기프티콘) 메일을 발송 중입니다...`,
                          );
                          try {
                            const res = await fetch("/api/send-email", {
                              method: "POST",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({
                                to: b.email,
                                subject: "🎁 모바일 교환권이 도착했습니다!",
                                html: `<p>${b.name} ${b.title}님,</p><p>생일을 진심으로 축하합니다! 🎉<br/>작은 정성이지만 아래 기프티콘으로 달콤한 하루 보내시길 바랍니다.</p><hr/><p>🎂 <b>[모바일 교환권] 스타벅스 달콤한 디저트 세트</b><br/>☕ 카페 아메리카노 T 2잔 + 🍰 부드러운 생크림 카스텔라</p><p>교환처: 전국 스타벅스 매장<br/>유효기간: 발행일로부터 93일</p><p style="font-size: 24px; text-align: center;">🎁<br/>( ˘͈ ᵕ ˘͈♡)☕</p><hr/><p>다시 한 번 생일 축하드립니다! 🥳</p>`,
                              }),
                            });
                            if (res.ok) {
                              addToast(
                                `${b.name}님에게 생일 선물을 발송했습니다!`,
                              );
                            } else {
                              addToast(
                                "메일 발송에 실패했습니다. 설정을 확인해주세요.",
                              );
                            }
                          } catch (e) {
                            addToast("메일 발송에 실패했습니다.");
                          }
                        }}
                        className={`flex-1 py-1.5 flex justify-center items-center gap-1.5 bg-teal-600 text-white text-[12px] font-bold rounded-[8px] transition-colors ${canSend ? "hover:bg-teal-700 active:scale-95 cursor-pointer" : "opacity-50 cursor-not-allowed"}`}
                      >
                        {" "}
                        <Gift className="w-3.5 h-3.5" /> 선물 보내기{" "}
                      </button>{" "}
                    </div>{" "}
                  </div>
                );
              })}{" "}
            </div>{" "}
            <div className="p-4 border-t border-gray-100 flex justify-end">
              {" "}
              <button
                onClick={() => setShowBirthdayModal(false)}
                className="px-5 py-2.5 bg-[#1D1D1F] active:scale-95 hover:bg-black text-white text-[14px] font-bold rounded-[12px] transition-colors"
              >
                {" "}
                닫기{" "}
              </button>{" "}
            </div>{" "}
          </div>{" "}
        </div>
      )}{" "}
    </div>
  );
}
