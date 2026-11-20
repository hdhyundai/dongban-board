import React, { useMemo, useState } from "react";
import {
  X,
  FileText,
  Sparkles,
  Copy,
  Check,
  Printer,
  Mail,
  Send,
  RefreshCw,
  Edit3,
  Eye,
  Plus,
  Trash2,
  AlertCircle,
  CheckCircle2,
  Clock,
  Circle,
  Calendar as CalendarIcon,
} from "lucide-react";
import { format } from "date-fns";
import { useAppStore } from "../../store/useAppStore";
import { TEAMS } from "../../lib/constants";
import { api } from "../../lib/api";
import { Task, TaskStatus } from "../../types";
import {
  AIReportDraft,
  ReportFollowUpItem,
  ReportType,
  buildExecutiveReportHtml,
  buildExecutiveReportPlainText,
  formatPureDateString,
  getTeamNameById,
  resolveTaskStatus,
} from "../../lib/reportTemplate";

interface AIReportModalProps {
  onClose: () => void;
}

const STATUS_META: Record<
  TaskStatus,
  { label: string; next: TaskStatus; textClass: string; bgClass: string }
> = {
  completed: {
    label: "완료",
    next: "in_progress",
    textClass: "text-emerald-700",
    bgClass: "bg-emerald-50 border-emerald-200 hover:bg-emerald-100",
  },
  in_progress: {
    label: "진행중",
    next: "completed",
    textClass: "text-blue-700",
    bgClass: "bg-blue-50 border-blue-200 hover:bg-blue-100",
  },
  todo: {
    label: "예정",
    next: "in_progress",
    textClass: "text-slate-600",
    bgClass: "bg-slate-100 border-slate-200 hover:bg-slate-200",
  },
};

function addDaysStr(dateStr: string, days: number): string {
  const parts = String(dateStr || "").split("-").map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) {
    const dt = new Date();
    dt.setDate(dt.getDate() + days);
    return format(dt, "yyyy-MM-dd");
  }
  const [y, m, d] = parts;
  const dt = new Date(y, m - 1, d + days);
  return format(dt, "yyyy-MM-dd");
}

async function parseApiJson(res: Response): Promise<any> {
  const rawText = await res.text();
  if (!rawText) {
    return {};
  }
  try {
    return JSON.parse(rawText);
  } catch {
    if (res.status === 413) {
      throw new Error("전송 데이터 크기가 너무 큽니다. 기간 또는 파트를 선택해 다시 시도해주세요.");
    }
    if (res.status === 502 || res.status === 503 || res.status === 504) {
      throw new Error(`서버 응답이 지연되고 있습니다 (HTTP ${res.status}). 잠시 후 다시 시도해주세요.`);
    }
    throw new Error(`서버에서 예기치 않은 응답(HTTP ${res.status})을 반환했습니다.`);
  }
}

export default function AIReportModal({ onClose }: AIReportModalProps) {
  const { tasks, members, currentUser, filterTeam, selectedDate, addToast } =
    useAppStore();

  const todayStr = format(new Date(), "yyyy-MM-dd");
  const currentHHMM = format(new Date(), "HH:mm");

  const currentMember = members.find((m) => m.email === currentUser?.email);
  const defaultAuthor = currentMember
    ? `${currentMember.name} ${currentMember.title}`
    : currentUser?.displayName || currentUser?.email?.split("@")[0] || "담당자";

  const [reportType, setReportType] = useState<ReportType>("daily");
  const [referenceDate, setReferenceDate] = useState<string>(
    format(selectedDate || new Date(), "yyyy-MM-dd") || todayStr
  );
  const [teamFilter, setTeamFilter] = useState<string>(filterTeam || "all");
  const [customContext, setCustomContext] = useState<string>("");

  const [draft, setDraft] = useState<AIReportDraft | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<"preview" | "edit">("preview");
  const [copiedType, setCopiedType] = useState<"text" | "html" | null>(null);

  // Email sending state
  const [showEmailPanel, setShowEmailPanel] = useState(false);
  const [recipientMode, setRecipientMode] = useState<"self" | "member" | "all">("self");
  const [selectedEmail, setSelectedEmail] = useState<string>(currentUser?.email || "");
  const [emailSubject, setEmailSubject] = useState<string>("");
  const [isSendingEmail, setIsSendingEmail] = useState(false);
  const [emailNotice, setEmailNotice] = useState<{
    type: "success" | "error";
    title: string;
    detail: string;
  } | null>(null);

  // Filter tasks matching current report configuration (live from store)
  const relevantTasks = useMemo(() => {
    const endRange =
      reportType === "weekly" ? addDaysStr(referenceDate, 6) : referenceDate;

    return tasks
      .filter((t) => {
        if (teamFilter !== "all" && t.teamId !== teamFilter) return false;
        if (!t.startDate || !t.endDate) return false;
        if (reportType === "daily") {
          return (
            (t.startDate <= referenceDate && t.endDate >= referenceDate) ||
            (t.status === "completed" &&
              (t.endDate === referenceDate || t.startDate === referenceDate))
          );
        }
        return t.startDate <= endRange && t.endDate >= referenceDate;
      })
      .map((t) => ({
        task: t,
        effectiveStatus: resolveTaskStatus(
          t,
          referenceDate,
          referenceDate === todayStr ? currentHHMM : undefined
        ),
      }))
      .sort((a, b) => {
        if (a.effectiveStatus !== b.effectiveStatus) {
          const order = { completed: 0, in_progress: 1, todo: 2 };
          return order[a.effectiveStatus] - order[b.effectiveStatus];
        }
        return `${a.task.startDate || ""} ${a.task.startTime || ""}`.localeCompare(
          `${b.task.startDate || ""} ${b.task.startTime || ""}`
        );
      });
  }, [tasks, reportType, referenceDate, teamFilter, todayStr, currentHHMM]);

  const liveCounts = useMemo(() => {
    let completed = 0;
    let inProgress = 0;
    let todo = 0;
    for (const item of relevantTasks) {
      if (item.effectiveStatus === "completed") completed++;
      else if (item.effectiveStatus === "in_progress") inProgress++;
      else todo++;
    }
    return { total: relevantTasks.length, completed, inProgress, todo };
  }, [relevantTasks]);

  const previewHtml = useMemo(() => {
    if (!draft) return "";
    return buildExecutiveReportHtml(draft, { includeCta: false });
  }, [draft]);

  const handleToggleTaskStatus = async (task: Task, currentStatus: TaskStatus) => {
    const nextStatus = STATUS_META[currentStatus].next;
    try {
      await api.saveTask(task.id, { ...task, status: nextStatus });
      addToast(
        `'${task.title}' 상태를 [${STATUS_META[nextStatus].label}]로 변경했습니다.`,
        "success"
      );
    } catch (err) {
      console.error(err);
      addToast("상태 변경 저장 중 오류가 발생했습니다.", "error");
    }
  };

  const handleGenerateReport = async () => {
    setIsGenerating(true);
    setErrorMsg(null);
    try {
      const periodEnd =
        reportType === "weekly" ? addDaysStr(referenceDate, 6) : referenceDate;
      const upcomingEnd = addDaysStr(periodEnd, reportType === "weekly" ? 7 : 3);

      // Only transmit tasks relevant to the selected period + upcoming window (compact payload)
      const scopedTasks = tasks
        .filter((t) => {
          if (!t || !t.startDate || !t.endDate) return false;
          if (teamFilter !== "all" && t.teamId !== teamFilter) return false;
          const overlapsPeriod =
            t.startDate <= periodEnd && t.endDate >= referenceDate;
          const completedOnDay =
            reportType === "daily" &&
            t.status === "completed" &&
            (t.endDate === referenceDate || t.startDate === referenceDate);
          const isUpcoming =
            t.startDate > periodEnd && t.startDate <= upcomingEnd;
          return overlapsPeriod || completedOnDay || isUpcoming;
        })
        .map((t) => ({
          id: t.id,
          teamId: t.teamId,
          title: t.title,
          assignee: t.assignee,
          startDate: t.startDate,
          endDate: t.endDate,
          startTime: t.startTime,
          endTime: t.endTime,
          location: t.location,
          description: t.description,
          isFocus: Boolean(t.isFocus),
          status: t.status,
          type: t.type,
        }));

      const res = await fetch("/api/reports/draft", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reportType,
          referenceDate,
          teamFilter,
          authorName: defaultAuthor,
          customContext: customContext.trim(),
          tasks: scopedTasks,
        }),
      });
      const data = await parseApiJson(res);
      if (!res.ok || !data.draft) {
        throw new Error(data.error || `보고서 초안 생성에 실패했습니다. (HTTP ${res.status})`);
      }
      setDraft(data.draft);
      setViewMode("preview");
      const subjectPeriod = formatPureDateString(data.draft.periodLabel).replace(/\s*\(당일\)$/, "");
      setEmailSubject(
        `[동반성장부] ${
          data.draft.reportType === "weekly" ? "주간" : "일일"
        } 업무 보고 (${subjectPeriod})`
      );
      addToast("AI 보고서 초안이 생성되었습니다.", "success");
    } catch (err: any) {
      console.error("Report draft generation error:", err);
      const msg = err?.message || "보고서 생성 중 오류가 발생했습니다.";
      setErrorMsg(msg);
      addToast(msg, "error");
    } finally {
      setIsGenerating(false);
    }
  };

  const handleCopyPlainText = async () => {
    if (!draft) return;
    try {
      await navigator.clipboard.writeText(buildExecutiveReportPlainText(draft));
      setCopiedType("text");
      addToast("보고서 텍스트가 클립보드에 복사되었습니다.", "success");
      setTimeout(() => setCopiedType(null), 2000);
    } catch {
      addToast("클립보드 복사에 실패했습니다.", "error");
    }
  };

  const handleCopyRichHtml = async () => {
    if (!draft) return;
    try {
      const html = buildExecutiveReportHtml(draft, { includeCta: false });
      const plain = buildExecutiveReportPlainText(draft);
      if (typeof ClipboardItem !== "undefined" && navigator.clipboard.write) {
        await navigator.clipboard.write([
          new ClipboardItem({
            "text/html": new Blob([html], { type: "text/html" }),
            "text/plain": new Blob([plain], { type: "text/plain" }),
          }),
        ]);
      } else {
        await navigator.clipboard.writeText(html);
      }
      setCopiedType("html");
      addToast("보고서 서식(HTML)이 복사되었습니다. 메일·문서에 바로 붙여넣기 하세요.", "success");
      setTimeout(() => setCopiedType(null), 2000);
    } catch {
      addToast("서식 복사에 실패했습니다.", "error");
    }
  };

  const handlePrintPdf = () => {
    if (!draft) return;
    const printHtml = buildExecutiveReportHtml(draft, { forPrint: true });
    const iframe = document.createElement("iframe");
    iframe.style.position = "fixed";
    iframe.style.right = "0";
    iframe.style.bottom = "0";
    iframe.style.width = "0";
    iframe.style.height = "0";
    iframe.style.border = "0";
    document.body.appendChild(iframe);

    const doc = iframe.contentDocument || iframe.contentWindow?.document;
    if (!doc || !iframe.contentWindow) {
      document.body.removeChild(iframe);
      addToast("인쇄 창을 준비할 수 없습니다.", "error");
      return;
    }

    doc.open();
    doc.write(printHtml);
    doc.close();

    setTimeout(() => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } finally {
        setTimeout(() => {
          if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
        }, 1200);
      }
    }, 250);
  };

  const handleSendEmailReport = async () => {
    if (!draft) return;
    const trimmedInput = selectedEmail.trim();
    const recipients =
      recipientMode === "all" ? "all" : trimmedInput;

    if (recipients !== "all" && !recipients) {
      addToast("수신자 이메일을 입력하거나 선택해주세요.", "error");
      return;
    }

    setIsSendingEmail(true);
    setEmailNotice(null);
    try {
      const emailHtml = buildExecutiveReportHtml(draft, { includeCta: true });
      const emailPlainText = buildExecutiveReportPlainText(draft);
      const res = await fetch("/api/reports/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          recipients,
          subject: emailSubject.trim() || `[동반성장부] ${draft.reportTitle}`,
          html: emailHtml,
          plainText: emailPlainText,
        }),
      });
      const data = await parseApiJson(res);
      if (!res.ok || !data.success) {
        throw new Error(data.error || `이메일 발송에 실패했습니다. (HTTP ${res.status})`);
      }
      const sentList: string[] = Array.isArray(data.sentTo) ? data.sentTo : [];
      const recipientSummary =
        sentList.length === 1
          ? sentList[0]
          : sentList.length > 1
            ? `${sentList[0]} 외 ${sentList.length - 1}명 (총 ${data.sentCount}건)`
            : `${data.sentCount}건`;

      const hasCorporateDomain = sentList.some((addr) => addr.toLowerCase().endsWith("@hd.com"));
      setEmailNotice({
        type: "success",
        title: `이메일 발송 완료: ${recipientSummary}`,
        detail: hasCorporateDomain
          ? "사내 메일(@hd.com)은 외부 발신 보안 필터에 의해 1~3분 지연되거나 스팸함·외부메일함으로 분류될 수 있습니다. 수신이 지연되면 스팸함 또는 외부(Gmail 등) 주소로 테스트해 보세요."
          : "정상적으로 발송 요청이 완료되었습니다. 1~2분 내 미수신 시 스팸함을 확인해주세요.",
      });
      addToast(
        `${recipientSummary} 로 보고서를 발송했습니다.${
          data.failCount ? ` (실패 ${data.failCount}건)` : ""
        }`,
        "success"
      );
      setShowEmailPanel(false);
    } catch (err: any) {
      const errMsg = err?.message || "이메일 발송 중 오류가 발생했습니다.";
      setEmailNotice({
        type: "error",
        title: "이메일 발송에 실패했습니다",
        detail: errMsg,
      });
      addToast(errMsg, "error");
    } finally {
      setIsSendingEmail(false);
    }
  };

  // Draft edit helpers
  const updateDraftField = <K extends keyof AIReportDraft>(
    key: K,
    value: AIReportDraft[K]
  ) => {
    setDraft((prev) => (prev ? { ...prev, [key]: value } : prev));
  };

  const updateHighlight = (index: number, value: string) => {
    setDraft((prev) => {
      if (!prev) return prev;
      const next = [...prev.keyHighlights];
      next[index] = value;
      return { ...prev, keyHighlights: next };
    });
  };

  const updateTaskSummary = (
    section: "completedTasks" | "inProgressTasks",
    id: string,
    summary: string
  ) => {
    setDraft((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        [section]: prev[section].map((t) =>
          t.id === id ? { ...t, aiSummary: summary } : t
        ),
      };
    });
  };

  const updateFollowUp = (
    index: number,
    patch: Partial<ReportFollowUpItem>
  ) => {
    setDraft((prev) => {
      if (!prev) return prev;
      const next = [...prev.followUps];
      next[index] = { ...next[index], ...patch };
      return { ...prev, followUps: next };
    });
  };

  return (
    <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center z-[260] p-2 sm:p-4 animate-in fade-in duration-200">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-[1360px] h-[92vh] max-h-[920px] overflow-hidden flex flex-col border border-slate-200">
        {/* Top Modal Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 bg-white shrink-0 gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-[#0A2540] text-white flex items-center justify-center shrink-0">
              <FileText className="w-4.5 h-4.5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-[16px] font-bold text-slate-900 tracking-tight truncate">
                AI 업무 보고서 작성
              </h2>
              <p className="text-[12px] text-slate-500 truncate">
                등록된 태스크 상태(완료 · 진행 중)를 자동 분류하여 공식 보고서 초안을 생성합니다
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer shrink-0"
            aria-label="닫기"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Main Split Layout */}
        <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
          {/* Left Configuration & Live Task Status Rail */}
          <aside className="w-full lg:w-[340px] xl:w-[360px] border-b lg:border-b-0 lg:border-r border-slate-200 bg-slate-50 flex flex-col shrink-0 max-h-[42vh] lg:max-h-none overflow-y-auto custom-scrollbar">
            <div className="p-4 space-y-4">
              {/* Report Type Segmented Control */}
              <div>
                <label className="block text-[12px] font-semibold text-slate-700 mb-1.5">
                  보고서 유형
                </label>
                <div className="grid grid-cols-2 gap-1 p-1 bg-slate-200/80 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setReportType("daily")}
                    className={`py-1.5 text-[12.5px] font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      reportType === "daily"
                        ? "bg-white text-slate-900 shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    일일 업무 보고
                  </button>
                  <button
                    type="button"
                    onClick={() => setReportType("weekly")}
                    className={`py-1.5 text-[12.5px] font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      reportType === "weekly"
                        ? "bg-white text-slate-900 shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    주간 업무 보고
                  </button>
                </div>
              </div>

              {/* Date & Scope */}
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[12px] font-semibold text-slate-700 mb-1.5">
                    {reportType === "weekly" ? "기준 시작일" : "기준 일자"}
                  </label>
                  <input
                    type="date"
                    value={referenceDate}
                    onChange={(e) => setReferenceDate(e.target.value)}
                    className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-[12.5px] font-medium text-slate-900 focus:border-[#007AFF] focus:outline-none tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-semibold text-slate-700 mb-1.5">
                    대상 파트
                  </label>
                  <select
                    value={teamFilter}
                    onChange={(e) => setTeamFilter(e.target.value)}
                    className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-[12.5px] font-medium text-slate-900 focus:border-[#007AFF] focus:outline-none"
                  >
                    <option value="all">동반성장부 전체</option>
                    {TEAMS.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Optional Custom Context */}
              <div>
                <label className="block text-[12px] font-semibold text-slate-700 mb-1.5">
                  추가 강조 · 특이사항 (선택)
                </label>
                <textarea
                  rows={2}
                  value={customContext}
                  onChange={(e) => setCustomContext(e.target.value)}
                  placeholder="예: 협력사 간담회 결과 보고 강조, 익일 임원 보고 준비 사항 포함"
                  className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-[12.5px] text-slate-900 placeholder:text-slate-400 focus:border-[#007AFF] focus:outline-none resize-none"
                />
              </div>

              {/* Generate Primary CTA */}
              <button
                type="button"
                onClick={handleGenerateReport}
                disabled={isGenerating}
                className="w-full py-2.5 px-4 bg-[#0A2540] hover:bg-[#13385e] disabled:opacity-60 text-white text-[13.5px] font-bold rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                {isGenerating ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>AI 보고서 초안 작성 중...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    <span>{draft ? "AI 보고서 다시 생성" : "AI 보고서 초안 생성"}</span>
                  </>
                )}
              </button>

              {/* Live Task Status Verification List */}
              <div className="pt-2 border-t border-slate-200">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[12px] font-bold text-slate-800">
                    반영 대상 태스크 ({liveCounts.total}건)
                  </span>
                  <span className="text-[11px] text-slate-500 tabular-nums">
                    완료 {liveCounts.completed} · 진행 {liveCounts.inProgress}
                    {liveCounts.todo > 0 ? ` · 예정 ${liveCounts.todo}` : ""}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 mb-2.5">
                  각 업무의 상태 버튼을 클릭하면 즉시 완료/진행중이 변경됩니다.
                </p>

                {relevantTasks.length === 0 ? (
                  <div className="py-6 px-3 text-center bg-white border border-slate-200 rounded-lg text-[12px] text-slate-500">
                    선택한 기간·파트에 등록된 일정이 없습니다.
                  </div>
                ) : (
                  <div className="space-y-1.5 max-h-[260px] lg:max-h-[340px] overflow-y-auto pr-0.5 custom-scrollbar">
                    {relevantTasks.map(({ task, effectiveStatus }) => {
                      const meta = STATUS_META[effectiveStatus];
                      return (
                        <div
                          key={task.id}
                          className="bg-white border border-slate-200 rounded-lg px-2.5 py-2 flex items-start justify-between gap-2"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="text-[11px] text-slate-500 flex items-center gap-1.5 tabular-nums">
                              <span className="font-semibold text-slate-700">
                                {getTeamNameById(task.teamId)}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="truncate">{task.assignee || "-"}</span>
                              <span aria-hidden="true">·</span>
                              <span>{task.startTime}</span>
                            </div>
                            <div className="text-[12.5px] font-semibold text-slate-900 truncate mt-0.5">
                              {task.title}
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() =>
                              handleToggleTaskStatus(task, effectiveStatus)
                            }
                            title="클릭하여 상태 전환"
                            className={`px-2 py-1 text-[11px] font-bold rounded border transition-colors shrink-0 cursor-pointer flex items-center gap-1 whitespace-nowrap ${meta.bgClass} ${meta.textClass}`}
                          >
                            {effectiveStatus === "completed" ? (
                              <CheckCircle2 className="w-3 h-3" />
                            ) : effectiveStatus === "in_progress" ? (
                              <Clock className="w-3 h-3" />
                            ) : (
                              <Circle className="w-3 h-3" />
                            )}
                            {meta.label}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </aside>

          {/* Right Document Preview / Editor Workspace */}
          <section className="flex-1 flex flex-col min-w-0 min-h-0 bg-[#EEF1F5]">
            {/* Action Toolbar when draft exists */}
            {draft && (
              <div className="bg-white border-b border-slate-200 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 shrink-0">
                {/* Preview / Edit Toggle */}
                <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg border border-slate-200">
                  <button
                    type="button"
                    onClick={() => setViewMode("preview")}
                    className={`px-3 py-1.5 text-[12px] font-semibold rounded-md flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                      viewMode === "preview"
                        ? "bg-white text-slate-900 shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    <Eye className="w-3.5 h-3.5" />
                    공식 양식 미리보기
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode("edit")}
                    className={`px-3 py-1.5 text-[12px] font-semibold rounded-md flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                      viewMode === "edit"
                        ? "bg-white text-slate-900 shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    초안 직접 편집
                  </button>
                </div>

                {/* Export & Delivery Buttons */}
                <div className="flex items-center gap-1.5 flex-wrap">
                  <button
                    type="button"
                    onClick={handleCopyPlainText}
                    className="px-3 py-1.5 bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 text-[12px] font-semibold rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {copiedType === "text" ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    텍스트 복사
                  </button>

                  <button
                    type="button"
                    onClick={handleCopyRichHtml}
                    className="px-3 py-1.5 bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 text-[12px] font-semibold rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {copiedType === "html" ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <FileText className="w-3.5 h-3.5" />
                    )}
                    서식 복사
                  </button>

                  <button
                    type="button"
                    onClick={handlePrintPdf}
                    className="px-3 py-1.5 bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 text-[12px] font-semibold rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    인쇄 / PDF
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowEmailPanel((prev) => !prev)}
                    className={`px-3 py-1.5 text-[12px] font-semibold rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap border ${
                      showEmailPanel
                        ? "bg-[#007AFF] text-white border-[#007AFF]"
                        : "bg-slate-900 hover:bg-slate-800 text-white border-slate-900"
                    }`}
                  >
                    <Mail className="w-3.5 h-3.5" />
                    이메일 발송
                  </button>
                </div>
              </div>
            )}

            {/* Inline Email Dispatch Bar */}
            {draft && showEmailPanel && (
              <div className="bg-slate-50 border-b border-slate-200 px-4 py-3 flex flex-col gap-2.5 shrink-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[12px] font-bold text-slate-700 mr-1">수신 대상:</span>
                  <button
                    type="button"
                    onClick={() => {
                      setRecipientMode("self");
                      setSelectedEmail(currentUser?.email || "");
                    }}
                    className={`px-2.5 py-1 text-[12px] font-semibold rounded-md border cursor-pointer ${
                      recipientMode === "self"
                        ? "bg-white text-[#007AFF] border-[#007AFF]"
                        : "bg-white text-slate-600 border-slate-300"
                    }`}
                  >
                    내 메일로 받기
                  </button>
                  <button
                    type="button"
                    onClick={() => setRecipientMode("member")}
                    className={`px-2.5 py-1 text-[12px] font-semibold rounded-md border cursor-pointer ${
                      recipientMode === "member"
                        ? "bg-white text-[#007AFF] border-[#007AFF]"
                        : "bg-white text-slate-600 border-slate-300"
                    }`}
                  >
                    부서원 지정
                  </button>
                  <button
                    type="button"
                    onClick={() => setRecipientMode("all")}
                    className={`px-2.5 py-1 text-[12px] font-semibold rounded-md border cursor-pointer ${
                      recipientMode === "all"
                        ? "bg-white text-[#007AFF] border-[#007AFF]"
                        : "bg-white text-slate-600 border-slate-300"
                    }`}
                  >
                    동반성장부 전체 발송 ({members.length}명)
                  </button>
                </div>

                <div className="flex flex-col sm:flex-row gap-2">
                  {recipientMode === "member" && (
                    <select
                      value={selectedEmail}
                      onChange={(e) => setSelectedEmail(e.target.value)}
                      className="sm:w-56 bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-[12px] font-medium text-slate-900"
                    >
                      <option value="">수신자 선택</option>
                      {members.map((m) => (
                        <option key={m.email} value={m.email}>
                          {m.name} {m.title} ({m.email})
                        </option>
                      ))}
                    </select>
                  )}
                  {recipientMode !== "all" && (
                    <input
                      type="text"
                      value={selectedEmail}
                      onChange={(e) => setSelectedEmail(e.target.value)}
                      placeholder="수신자 이메일 (쉼표로 여러 명 입력 가능)"
                      className="sm:w-64 bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-[12px] text-slate-900"
                    />
                  )}
                  <input
                    type="text"
                    value={emailSubject}
                    onChange={(e) => setEmailSubject(e.target.value)}
                    placeholder="메일 제목"
                    className="flex-1 bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-[12px] font-medium text-slate-900"
                  />
                  <button
                    type="button"
                    onClick={handleSendEmailReport}
                    disabled={isSendingEmail}
                    className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-[12px] font-bold rounded-lg flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <Send className="w-3.5 h-3.5" />
                    {isSendingEmail ? "발송 중..." : "보고서 발송"}
                  </button>
                </div>
                <p className="text-[11px] text-slate-500">
                  {recipientMode === "all"
                    ? `등록된 동반성장부 부서원 ${members.filter((m) => m.email).length}명 전원에게 개별 발송됩니다.`
                    : `입력된 이메일 주소(${selectedEmail.trim() || "미입력"})로 발송됩니다. 다른 주소로 받으려면 직접 수정하세요.`}
                </p>
              </div>
            )}

            {/* Main Viewport Content */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-6 custom-scrollbar">
              {/* Email Dispatch Result Banner */}
              {emailNotice && (
                <div
                  className={`max-w-[880px] mx-auto mb-4 rounded-xl p-3.5 border flex items-start gap-3 ${
                    emailNotice.type === "success"
                      ? "bg-emerald-50 border-emerald-200"
                      : "bg-rose-50 border-rose-200"
                  }`}
                >
                  {emailNotice.type === "success" ? (
                    <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                  ) : (
                    <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                  )}
                  <div className="flex-1 min-w-0">
                    <div
                      className={`text-[13px] font-bold ${
                        emailNotice.type === "success" ? "text-emerald-900" : "text-rose-900"
                      }`}
                    >
                      {emailNotice.title}
                    </div>
                    <p
                      className={`text-[12px] mt-0.5 break-words ${
                        emailNotice.type === "success" ? "text-emerald-800" : "text-rose-700"
                      }`}
                    >
                      {emailNotice.detail}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setEmailNotice(null)}
                    className="p-1 text-slate-400 hover:text-slate-700 rounded cursor-pointer shrink-0"
                    aria-label="알림 닫기"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              {/* Error Banner */}
              {errorMsg && (
                <div className="max-w-[880px] mx-auto mb-4 bg-rose-50 border border-rose-200 rounded-xl p-4 flex items-start gap-3">
                  <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                  <div className="flex-1 min-w-0">
                    <div className="text-[13px] font-bold text-rose-900">
                      보고서 생성에 실패했습니다
                    </div>
                    <p className="text-[12.5px] text-rose-700 mt-0.5 break-words">
                      {errorMsg}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleGenerateReport}
                    className="px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white text-[12px] font-semibold rounded-lg shrink-0 cursor-pointer"
                  >
                    다시 시도
                  </button>
                </div>
              )}

              {/* Loading Skeleton */}
              {isGenerating && (
                <div className="max-w-[880px] mx-auto bg-white border border-slate-200 rounded-lg p-8 space-y-6 animate-pulse">
                  <div className="h-1.5 bg-slate-200 rounded w-full" />
                  <div className="flex justify-between items-start gap-6">
                    <div className="space-y-2.5 flex-1">
                      <div className="h-3 bg-slate-200 rounded w-40" />
                      <div className="h-7 bg-slate-200 rounded w-3/4" />
                      <div className="h-3.5 bg-slate-100 rounded w-1/2" />
                    </div>
                    <div className="w-48 h-16 bg-slate-100 rounded border border-slate-200" />
                  </div>
                  <div className="grid grid-cols-4 gap-3">
                    <div className="h-16 bg-slate-100 rounded" />
                    <div className="h-16 bg-slate-100 rounded" />
                    <div className="h-16 bg-slate-100 rounded" />
                    <div className="h-16 bg-slate-100 rounded" />
                  </div>
                  <div className="space-y-2">
                    <div className="h-4 bg-slate-200 rounded w-48" />
                    <div className="h-24 bg-slate-100 rounded w-full" />
                  </div>
                  <div className="space-y-2">
                    <div className="h-4 bg-slate-200 rounded w-44" />
                    <div className="h-32 bg-slate-100 rounded w-full" />
                  </div>
                </div>
              )}

              {/* Initial Empty / Ready State */}
              {!isGenerating && !draft && (
                <div className="max-w-[760px] mx-auto bg-white border border-slate-200 rounded-xl p-8 sm:p-10 text-center my-4">
                  <div className="w-12 h-12 rounded-xl bg-slate-100 text-[#0A2540] flex items-center justify-center mx-auto mb-4">
                    <CalendarIcon className="w-6 h-6" />
                  </div>
                  <h3 className="text-[18px] font-bold text-slate-900 mb-2">
                    공식 업무 보고서 초안 준비 완료
                  </h3>
                  <p className="text-[13.5px] text-slate-600 max-w-md mx-auto leading-relaxed mb-6">
                    좌측에서 기준일과 태스크 상태(완료 · 진행중)를 확인한 뒤 버튼을 누르면,
                    결재란·성과 요약·완료/진행 표·후속 계획이 포함된 공식 보고서 초안을 AI가 작성합니다.
                  </p>

                  <div className="grid grid-cols-3 gap-3 max-w-md mx-auto mb-6 text-left">
                    <div className="border border-slate-200 rounded-lg p-3 bg-slate-50">
                      <div className="text-[11px] font-semibold text-slate-500">전체 대상</div>
                      <div className="text-[20px] font-bold text-slate-900 tabular-nums mt-0.5">
                        {liveCounts.total}건
                      </div>
                    </div>
                    <div className="border border-emerald-200 rounded-lg p-3 bg-emerald-50/50">
                      <div className="text-[11px] font-semibold text-emerald-700">완료 업무</div>
                      <div className="text-[20px] font-bold text-emerald-700 tabular-nums mt-0.5">
                        {liveCounts.completed}건
                      </div>
                    </div>
                    <div className="border border-blue-200 rounded-lg p-3 bg-blue-50/50">
                      <div className="text-[11px] font-semibold text-blue-700">진행 중</div>
                      <div className="text-[20px] font-bold text-blue-700 tabular-nums mt-0.5">
                        {liveCounts.inProgress}건
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleGenerateReport}
                    className="px-6 py-2.5 bg-[#0A2540] hover:bg-[#13385e] text-white text-[14px] font-bold rounded-lg transition-colors inline-flex items-center gap-2 cursor-pointer"
                  >
                    <Sparkles className="w-4 h-4" />
                    AI 보고서 초안 생성하기
                  </button>
                </div>
              )}

              {/* Rendered Official Report Preview */}
              {!isGenerating && draft && viewMode === "preview" && (
                <div
                  className="mx-auto"
                  dangerouslySetInnerHTML={{ __html: previewHtml }}
                />
              )}

              {/* Structured Report Draft Editor */}
              {!isGenerating && draft && viewMode === "edit" && (
                <div className="max-w-[880px] mx-auto bg-white border border-slate-200 rounded-xl p-6 space-y-6">
                  <div className="flex items-center justify-between pb-3 border-b border-slate-200">
                    <h3 className="text-[15px] font-bold text-slate-900">
                      보고서 초안 직접 편집
                    </h3>
                    <span className="text-[12px] text-slate-500">
                      수정 내용은 미리보기·복사·PDF·이메일에 즉시 반영됩니다
                    </span>
                  </div>

                  {/* Basic Metadata */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="sm:col-span-2">
                      <label className="block text-[12px] font-semibold text-slate-700 mb-1">
                        보고서 제목
                      </label>
                      <input
                        type="text"
                        value={draft.reportTitle}
                        onChange={(e) => updateDraftField("reportTitle", e.target.value)}
                        className="w-full border border-slate-300 rounded-lg px-3 py-2 text-[13.5px] font-semibold text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block text-[12px] font-semibold text-slate-700 mb-1">
                        작성자
                      </label>
                      <input
                        type="text"
                        value={draft.authorName}
                        onChange={(e) => updateDraftField("authorName", e.target.value)}
                        className="w-full border border-slate-300 rounded-lg px-3 py-2 text-[13.5px] text-slate-900"
                      />
                    </div>
                  </div>

                  {/* 1. Executive Summary & Highlights */}
                  <div className="space-y-3">
                    <label className="block text-[13px] font-bold text-[#0A2540]">
                      1. 종합 요약 (Executive Summary)
                    </label>
                    <textarea
                      rows={3}
                      value={draft.executiveSummary}
                      onChange={(e) =>
                        updateDraftField("executiveSummary", e.target.value)
                      }
                      className="w-full border border-slate-300 rounded-lg px-3 py-2 text-[13px] text-slate-900 leading-relaxed"
                    />
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[12px] font-semibold text-slate-700">
                          핵심 하이라이트 항목
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            updateDraftField("keyHighlights", [
                              ...draft.keyHighlights,
                              "",
                            ])
                          }
                          className="text-[12px] font-semibold text-[#007AFF] hover:underline flex items-center gap-1 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" /> 항목 추가
                        </button>
                      </div>
                      {draft.keyHighlights.map((h, i) => (
                        <div key={i} className="flex gap-2">
                          <input
                            type="text"
                            value={h}
                            onChange={(e) => updateHighlight(i, e.target.value)}
                            className="flex-1 border border-slate-300 rounded-lg px-3 py-1.5 text-[12.5px] text-slate-900"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              updateDraftField(
                                "keyHighlights",
                                draft.keyHighlights.filter((_, idx) => idx !== i)
                              )
                            }
                            className="p-2 text-slate-400 hover:text-rose-600 cursor-pointer"
                            aria-label="삭제"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* 2. Completed Tasks */}
                  <div className="space-y-2.5 pt-3 border-t border-slate-200">
                    <label className="block text-[13px] font-bold text-[#0A2540]">
                      2. 완료 업무 실적 ({draft.completedTasks.length}건)
                    </label>
                    <input
                      type="text"
                      value={draft.completedOverview}
                      onChange={(e) =>
                        updateDraftField("completedOverview", e.target.value)
                      }
                      placeholder="완료 업무 총평"
                      className="w-full border border-slate-300 rounded-lg px-3 py-2 text-[12.5px] text-slate-900"
                    />
                    {draft.completedTasks.map((t) => (
                      <div
                        key={t.id}
                        className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-1.5"
                      >
                        <div className="text-[12px] font-bold text-slate-800">
                          [{t.teamName}] {t.title} · {t.assignee}
                        </div>
                        <textarea
                          rows={2}
                          value={t.aiSummary || t.description}
                          onChange={(e) =>
                            updateTaskSummary("completedTasks", t.id, e.target.value)
                          }
                          className="w-full bg-white border border-slate-300 rounded-md px-2.5 py-1.5 text-[12.5px] text-slate-800"
                        />
                      </div>
                    ))}
                  </div>

                  {/* 3. In-Progress Tasks */}
                  <div className="space-y-2.5 pt-3 border-t border-slate-200">
                    <label className="block text-[13px] font-bold text-[#0A2540]">
                      3. 진행 중인 업무 현황 ({draft.inProgressTasks.length}건)
                    </label>
                    <input
                      type="text"
                      value={draft.inProgressOverview}
                      onChange={(e) =>
                        updateDraftField("inProgressOverview", e.target.value)
                      }
                      placeholder="진행 중 업무 총평"
                      className="w-full border border-slate-300 rounded-lg px-3 py-2 text-[12.5px] text-slate-900"
                    />
                    {draft.inProgressTasks.map((t) => (
                      <div
                        key={t.id}
                        className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-1.5"
                      >
                        <div className="text-[12px] font-bold text-slate-800">
                          [{t.teamName}] {t.title} · {t.assignee}
                        </div>
                        <textarea
                          rows={2}
                          value={t.aiSummary || t.description}
                          onChange={(e) =>
                            updateTaskSummary("inProgressTasks", t.id, e.target.value)
                          }
                          className="w-full bg-white border border-slate-300 rounded-md px-2.5 py-1.5 text-[12.5px] text-slate-800"
                        />
                      </div>
                    ))}
                  </div>

                  {/* 5. Follow-Ups */}
                  <div className="space-y-2.5 pt-3 border-t border-slate-200">
                    <div className="flex items-center justify-between">
                      <label className="block text-[13px] font-bold text-[#0A2540]">
                        주요 이슈 · 협조 요청 및 향후 추진 계획
                      </label>
                      <button
                        type="button"
                        onClick={() =>
                          updateDraftField("followUps", [
                            ...draft.followUps,
                            { item: "", owner: "", action: "", priority: "보통" },
                          ])
                        }
                        className="text-[12px] font-semibold text-[#007AFF] hover:underline flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" /> 안건 추가
                      </button>
                    </div>

                    {draft.followUps.map((fu, idx) => (
                      <div
                        key={idx}
                        className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center bg-slate-50 p-2.5 rounded-lg border border-slate-200"
                      >
                        <select
                          value={fu.priority}
                          onChange={(e) =>
                            updateFollowUp(idx, {
                              priority: e.target.value as ReportFollowUpItem["priority"],
                            })
                          }
                          className="sm:col-span-2 bg-white border border-slate-300 rounded-md px-2 py-1.5 text-[12px] font-semibold"
                        >
                          <option value="높음">높음</option>
                          <option value="보통">보통</option>
                          <option value="참고">참고</option>
                        </select>
                        <input
                          type="text"
                          value={fu.owner}
                          onChange={(e) => updateFollowUp(idx, { owner: e.target.value })}
                          placeholder="담당 (예: 기획과 홍길동 책임)"
                          className="sm:col-span-3 bg-white border border-slate-300 rounded-md px-2.5 py-1.5 text-[12px]"
                        />
                        <input
                          type="text"
                          value={fu.item}
                          onChange={(e) => updateFollowUp(idx, { item: e.target.value })}
                          placeholder="안건 / 이슈"
                          className="sm:col-span-3 bg-white border border-slate-300 rounded-md px-2.5 py-1.5 text-[12px]"
                        />
                        <input
                          type="text"
                          value={fu.action}
                          onChange={(e) => updateFollowUp(idx, { action: e.target.value })}
                          placeholder="조치 방안 및 계획"
                          className="sm:col-span-3 bg-white border border-slate-300 rounded-md px-2.5 py-1.5 text-[12px]"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            updateDraftField(
                              "followUps",
                              draft.followUps.filter((_, i) => i !== idx)
                            )
                          }
                          className="sm:col-span-1 p-1.5 text-slate-400 hover:text-rose-600 flex justify-center cursor-pointer"
                          aria-label="삭제"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>

                  {/* Closing Note */}
                  <div className="space-y-1.5 pt-3 border-t border-slate-200">
                    <label className="block text-[13px] font-bold text-[#0A2540]">
                      종합 의견
                    </label>
                    <textarea
                      rows={2}
                      value={draft.closingNote}
                      onChange={(e) => updateDraftField("closingNote", e.target.value)}
                      className="w-full border border-slate-300 rounded-lg px-3 py-2 text-[12.5px] text-slate-900"
                    />
                  </div>
                </div>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
