import React, { useEffect, useMemo, useRef, useState } from "react";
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
  Circle,
  Calendar as CalendarIcon,
  PenTool,
  ScrollText,
  PanelLeftClose,
  PanelLeftOpen,
  Image as ImageIcon,
  Download,
} from "lucide-react";
import { toBlob, toJpeg } from "html-to-image";
import { format } from "date-fns";
import { useAppStore } from "../../store/useAppStore";
import { TEAMS } from "../../lib/constants";
import { WORKSPACE_ART } from "../../lib/visualAssets";
import { TaskStatus } from "../../types";
import {
  AIReportDraft,
  ReportFollowUpItem,
  ReportFontStyle,
  ReportPaperStyle,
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
  { label: string; textClass: string; bgClass: string }
> = {
  completed: {
    label: "진행완료",
    textClass: "text-emerald-700",
    bgClass: "bg-emerald-50 border-emerald-200",
  },
  todo: {
    label: "진행예정",
    textClass: "text-blue-700",
    bgClass: "bg-blue-50 border-blue-200",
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
  const [paperStyle, setPaperStyle] = useState<ReportPaperStyle>("paper");
  const [fontStyle, setFontStyle] = useState<ReportFontStyle>("handwriting");
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [copiedType, setCopiedType] = useState<"text" | "html" | "image" | null>(null);
  const [isCapturingImage, setIsCapturingImage] = useState(false);

  // Email sending state
  const [showEmailPanel, setShowEmailPanel] = useState(false);
  const [recipientMode, setRecipientMode] = useState<"self" | "member" | "all">("self");
  const [emailDeliveryMode, setEmailDeliveryMode] = useState<"image" | "html">("image");
  const [selectedEmail, setSelectedEmail] = useState<string>(currentUser?.email || "");
  const [emailSubject, setEmailSubject] = useState<string>("");
  const [isSendingEmail, setIsSendingEmail] = useState(false);
  const [emailNotice, setEmailNotice] = useState<{
    type: "success" | "error";
    title: string;
    detail: string;
  } | null>(null);

  // Preload macro cotton paper texture as an inline data URL so SVG foreignObject capture always embeds it reliably
  const paperTextureDataUrlRef = useRef<string>("");
  useEffect(() => {
    let cancelled = false;
    fetch(WORKSPACE_ART.reportPaper)
      .then((r) => (r.ok ? r.blob() : null))
      .then((blob) => {
        if (!blob || cancelled) return;
        const reader = new FileReader();
        reader.onloadend = () => {
          if (!cancelled && typeof reader.result === "string") {
            paperTextureDataUrlRef.current = reader.result;
          }
        };
        reader.readAsDataURL(blob);
      })
      .catch(() => {
        // Fallback to direct asset URL if preload fails
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Filter tasks matching current report configuration (live from store)
  const relevantTasks = useMemo(() => {
    const endRange =
      reportType === "weekly" ? addDaysStr(referenceDate, 6) : referenceDate;

    return tasks
      .filter((t) => {
        if (teamFilter !== "all" && t.teamId !== teamFilter) return false;
        if (!t.startDate || !t.endDate) return false;
        if (reportType === "daily") {
          return t.startDate <= referenceDate && t.endDate >= referenceDate;
        }
        return t.startDate <= endRange && t.endDate >= referenceDate;
      })
      .map((t) => ({
        task: t,
        effectiveStatus: resolveTaskStatus(t, todayStr, currentHHMM),
      }))
      .sort((a, b) => {
        if (a.effectiveStatus !== b.effectiveStatus) {
          return a.effectiveStatus === "completed" ? -1 : 1;
        }
        return `${a.task.startDate || ""} ${a.task.startTime || ""}`.localeCompare(
          `${b.task.startDate || ""} ${b.task.startTime || ""}`
        );
      });
  }, [tasks, reportType, referenceDate, teamFilter, todayStr, currentHHMM]);

  const liveCounts = useMemo(() => {
    let completed = 0;
    let planned = 0;
    for (const item of relevantTasks) {
      if (item.effectiveStatus === "completed") completed++;
      else planned++;
    }
    return { total: relevantTasks.length, completed, planned };
  }, [relevantTasks]);

  const previewHtml = useMemo(() => {
    if (!draft) return "";
    return buildExecutiveReportHtml(draft, {
      includeCta: false,
      paperStyle,
      fontStyle,
      paperTextureUrl: WORKSPACE_ART.reportPaper,
    });
  }, [draft, paperStyle, fontStyle]);

  const isPaperSurface = paperStyle === "paper" || paperStyle === "lined";
  const isHandFont = fontStyle === "handwriting" || fontStyle === "neatHand";

  const readyPaperInlineStyle = useMemo<React.CSSProperties>(() => {
    if (!isPaperSurface) return {};
    const layers: string[] = [];
    const sizes: string[] = [];
    const positions: string[] = [];
    const repeats: string[] = [];

    if (paperStyle === "lined") {
      layers.push(
        "linear-gradient(90deg, transparent 0px, transparent 48px, rgba(185, 92, 76, 0.20) 48px, rgba(185, 92, 76, 0.20) 49.5px, transparent 49.5px)"
      );
      sizes.push("100% 100%");
      positions.push("0 0");
      repeats.push("no-repeat");

      layers.push(
        "repeating-linear-gradient(180deg, transparent 0px, transparent 31px, rgba(138, 120, 96, 0.16) 31px, rgba(138, 120, 96, 0.16) 32px)"
      );
      sizes.push("100% 32px");
      positions.push("0 24px");
      repeats.push("repeat");
    }

    layers.push(
      "linear-gradient(180deg, rgba(252, 249, 242, 0.48) 0%, rgba(248, 243, 232, 0.36) 55%, rgba(242, 235, 220, 0.54) 100%)"
    );
    sizes.push("100% 100%");
    positions.push("0 0");
    repeats.push("no-repeat");

    layers.push(`url("${WORKSPACE_ART.reportPaper}")`);
    sizes.push("142% 142%");
    positions.push("center center");
    repeats.push("no-repeat");

    return {
      backgroundColor: "#FAF6EC",
      backgroundImage: layers.join(", "),
      backgroundSize: sizes.join(", "),
      backgroundPosition: positions.join(", "),
      backgroundRepeat: repeats.join(", "),
      borderColor: "#D8CEBC",
      boxShadow:
        "inset 0 0 42px rgba(132, 108, 76, 0.085), inset 0 1px 0 rgba(255, 255, 255, 0.85), 0 1px 2px rgba(45, 36, 24, 0.14), 0 9px 0 -4px #F1EADE, 0 9px 2px -3px rgba(45, 36, 24, 0.16), 0 18px 0 -8px #E7DEC9, 0 18px 3px -7px rgba(45, 36, 24, 0.14), 0 22px 44px -14px rgba(38, 29, 18, 0.26)",
    };
  }, [isPaperSurface, paperStyle]);

  const readyFontClass =
    fontStyle === "handwriting"
      ? "font-hand-pen"
      : fontStyle === "neatHand"
        ? "font-hand-neat"
        : "font-hd";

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
          const isUpcoming =
            t.startDate > periodEnd && t.startDate <= upcomingEnd;
          return overlapsPeriod || isUpcoming;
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
          authorName: "",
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

  const ensurePaperTextureDataUrl = async (): Promise<string> => {
    if (paperTextureDataUrlRef.current) return paperTextureDataUrlRef.current;
    try {
      const res = await fetch(WORKSPACE_ART.reportPaper);
      if (res.ok) {
        const blob = await res.blob();
        const dataUrl = await new Promise<string>((resolve) => {
          const reader = new FileReader();
          reader.onloadend = () =>
            resolve(typeof reader.result === "string" ? reader.result : WORKSPACE_ART.reportPaper);
          reader.onerror = () => resolve(WORKSPACE_ART.reportPaper);
          reader.readAsDataURL(blob);
        });
        paperTextureDataUrlRef.current = dataUrl;
        return dataUrl;
      }
    } catch {
      // ignore and fall back to asset path
    }
    return WORKSPACE_ART.reportPaper;
  };

  /**
   * Renders the exact report preview (cotton paper texture, lined ruling, Korean handwriting font,
   * bold key points, and shadows) onto a clean 960px stage and captures it as a crisp 2x image.
   */
  const captureReportImage = async (
    formatType: "jpeg" | "pngBlob"
  ): Promise<string | Blob> => {
    if (!draft) {
      throw new Error("생성된 보고서 초안이 없습니다.");
    }
    const textureUrl = isPaperSurface ? await ensurePaperTextureDataUrl() : "";
    const captureHtml = buildExecutiveReportHtml(draft, {
      includeCta: false,
      paperStyle,
      fontStyle,
      paperTextureUrl: textureUrl,
    });

    const outerHost = document.createElement("div");
    outerHost.style.position = "fixed";
    outerHost.style.left = "-14000px";
    outerHost.style.top = "0";
    outerHost.style.width = "1008px";
    outerHost.style.pointerEvents = "none";
    outerHost.style.zIndex = "-9999";

    const stage = document.createElement("div");
    stage.className = readyFontClass;
    stage.style.width = "1008px";
    stage.style.padding = "24px 24px 28px 24px";
    stage.style.boxSizing = "border-box";
    stage.style.backgroundColor = isPaperSurface ? "#E6DFD1" : "#EEF1F5";
    stage.innerHTML = captureHtml;

    outerHost.appendChild(stage);
    document.body.appendChild(outerHost);

    try {
      const fontsReady = (document as Document & { fonts?: FontFaceSet }).fonts?.ready;
      if (fontsReady) {
        await Promise.race([
          fontsReady,
          new Promise((resolve) => setTimeout(resolve, 1200)),
        ]);
      }
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
      );

      const commonOptions = {
        pixelRatio: 2,
        cacheBust: false,
        backgroundColor: isPaperSurface ? "#E6DFD1" : "#EEF1F5",
        skipAutoScale: true,
      };

      if (formatType === "jpeg") {
        return await toJpeg(stage, {
          ...commonOptions,
          quality: 0.9,
        });
      }
      const blob = await toBlob(stage, commonOptions);
      if (!blob) {
        throw new Error("보고서 이미지를 생성하지 못했습니다.");
      }
      return blob;
    } finally {
      if (outerHost.parentNode) {
        outerHost.parentNode.removeChild(outerHost);
      }
    }
  };

  const triggerPngDownload = (blob: Blob) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `HD현대삼호_${reportType === "weekly" ? "주간" : "일일"}업무보고_${referenceDate}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  };

  const handleCopyReportImage = async () => {
    if (!draft || isCapturingImage) return;
    setIsCapturingImage(true);
    try {
      const blob = (await captureReportImage("pngBlob")) as Blob;
      if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
        try {
          await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
          setCopiedType("image");
          addToast(
            "웹 화면 그대로(종이·손글씨 포함) 이미지로 복사했습니다. 메일 본문에 Ctrl+V로 바로 붙여넣기 하세요.",
            "success"
          );
          setTimeout(() => setCopiedType(null), 2200);
          return;
        } catch {
          // Clipboard image write blocked (e.g. iframe policy) -> download PNG directly
        }
      }
      triggerPngDownload(blob);
      addToast("클립보드 제한으로 보고서 PNG 이미지를 바로 저장했습니다.", "success");
    } catch (err: any) {
      console.error("Report image copy failed:", err);
      addToast(err?.message || "보고서 이미지 복사에 실패했습니다.", "error");
    } finally {
      setIsCapturingImage(false);
    }
  };

  const handleDownloadReportImage = async () => {
    if (!draft || isCapturingImage) return;
    setIsCapturingImage(true);
    try {
      const blob = (await captureReportImage("pngBlob")) as Blob;
      triggerPngDownload(blob);
      addToast("보고서 이미지(PNG)를 저장했습니다.", "success");
    } catch (err: any) {
      console.error("Report image download failed:", err);
      addToast(err?.message || "보고서 이미지 저장에 실패했습니다.", "error");
    } finally {
      setIsCapturingImage(false);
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

  const handlePrintPdf = () => {
    if (!draft) return;
    const printHtml = buildExecutiveReportHtml(draft, {
      forPrint: true,
      paperStyle,
      fontStyle,
      paperTextureUrl: WORKSPACE_ART.reportPaper,
    });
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

    const triggerPrint = () => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } finally {
        setTimeout(() => {
          if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
        }, 1200);
      }
    };

    const fontsReady = (doc as Document & { fonts?: FontFaceSet }).fonts?.ready;
    if (fontsReady) {
      Promise.race([
        fontsReady,
        new Promise((resolve) => setTimeout(resolve, 900)),
      ]).then(() => setTimeout(triggerPrint, 120));
    } else {
      setTimeout(triggerPrint, 350);
    }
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
      const emailHtml = buildExecutiveReportHtml(draft, {
        includeCta: true,
        forEmail: true,
        paperStyle,
        fontStyle,
      });
      const emailPlainText = buildExecutiveReportPlainText(draft);

      let reportImageDataUrl: string | undefined;
      if (emailDeliveryMode === "image") {
        try {
          reportImageDataUrl = (await captureReportImage("jpeg")) as string;
        } catch (capErr) {
          console.warn("Report image capture failed, falling back to styled HTML email:", capErr);
        }
      }

      const res = await fetch("/api/reports/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          recipients,
          subject: emailSubject.trim() || `[동반성장부] ${draft.reportTitle}`,
          html: emailHtml,
          plainText: emailPlainText,
          reportImageDataUrl,
          deliveryPreference: emailDeliveryMode,
          reportTitle: draft.reportTitle,
          periodLabel: draft.periodLabel,
          paperStyle,
        }),
      });
      const data = await parseApiJson(res);
      if (!res.ok || !data.success) {
        throw new Error(data.error || `이메일 발송에 실패했습니다. (HTTP ${res.status})`);
      }
      const sentList: string[] = Array.isArray(data.sentTo) ? data.sentTo : [];
      const deliveryModes: string[] = Array.isArray(data.deliveryModes) ? data.deliveryModes : [];
      const sentAsExactImage =
        deliveryModes.includes("image_cid") || deliveryModes.includes("image_url");
      const usedWebhookHtmlFallback = deliveryModes.includes("html_fallback");

      const recipientSummary =
        sentList.length === 1
          ? sentList[0]
          : sentList.length > 1
            ? `${sentList[0]} 외 ${sentList.length - 1}명 (총 ${data.sentCount}건)`
            : `${data.sentCount}건`;

      const hasCorporateDomain = sentList.some((addr) => addr.toLowerCase().endsWith("@hd.com"));
      let detailMsg: string;
      if (sentAsExactImage) {
        detailMsg = hasCorporateDomain
          ? "웹 화면 그대로(종이 질감·손글씨 포함) 고해상도 이미지 HTML 메일로 발송했습니다. 사내 메일(@hd.com)은 보안 필터로 1~3분 지연될 수 있습니다."
          : "웹 화면 그대로(종이 질감·손글씨 포함) 고해상도 이미지 HTML 메일로 발송되었습니다.";
      } else if (usedWebhookHtmlFallback) {
        detailMsg =
          "현재 미리보기 서버(웹훅 발송)에서는 메일 본문에 이미지를 직접 첨부할 수 없어 서식 HTML로 발송되었습니다. 종이·손글씨 이미지 그대로 자동 발송하려면 SMTP_PASS(Gmail 앱 비밀번호)를 설정하거나 배포 서버에서 발송해 주세요. 지금 바로 필요하면 상단 '이미지 복사' 버튼으로 메일에 바로 붙여넣기 하실 수 있습니다.";
      } else {
        detailMsg = hasCorporateDomain
          ? "서식 HTML 메일로 발송했습니다. 사내 메일(@hd.com)은 외부 발신 보안 필터에 의해 1~3분 지연되거나 스팸함·외부메일함으로 분류될 수 있습니다."
          : "서식 HTML 메일로 정상 발송되었습니다. 1~2분 내 미수신 시 스팸함을 확인해주세요.";
      }

      setEmailNotice({
        type: "success",
        title: `이메일 발송 완료: ${recipientSummary}`,
        detail: detailMsg,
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
    <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center z-[260] p-1.5 sm:p-3 animate-in fade-in duration-200">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-[1460px] h-[95vh] max-h-[980px] overflow-hidden flex flex-col border border-slate-200">
        {/* Top Modal Header */}
        <div className="flex items-center justify-between px-5 py-3 border-b border-slate-200 bg-white shrink-0 gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-[#0A2540] text-white flex items-center justify-center shrink-0">
              <FileText className="w-4.5 h-4.5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-[16px] font-bold text-slate-900 tracking-tight truncate">
                AI 업무 보고서 작성
              </h2>
              <p className="text-[12px] text-slate-500 truncate">
                일정 날짜를 기준으로 진행완료 · 진행예정을 자동 분류하여 공식 보고서 초안을 생성합니다
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setIsSidebarCollapsed((prev) => !prev)}
              className="px-2.5 py-1.5 text-[12px] font-semibold text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200/80 rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
              title={isSidebarCollapsed ? "좌측 설정 패널 열기" : "보고서 전체 넓게 보기"}
            >
              {isSidebarCollapsed ? (
                <>
                  <PanelLeftOpen className="w-4 h-4" />
                  <span>설정 패널 열기</span>
                </>
              ) : (
                <>
                  <PanelLeftClose className="w-4 h-4" />
                  <span>보고서 넓게 보기</span>
                </>
              )}
            </button>
            <button
              onClick={onClose}
              className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer shrink-0"
              aria-label="닫기"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Main Split Layout */}
        <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
          {/* Left Configuration & Live Task Status Rail */}
          {!isSidebarCollapsed && (
          <aside className="w-full lg:w-[300px] xl:w-[320px] border-b lg:border-b-0 lg:border-r border-slate-200 bg-slate-50 flex flex-col shrink-0 max-h-[38vh] lg:max-h-none overflow-y-auto custom-scrollbar">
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
                  placeholder={
                    reportType === "weekly"
                      ? "예: 협력사 간담회 결과 강조, 차주 임원 보고 준비 사항 포함"
                      : "예: 협력사 간담회 결과 강조, 익일 주요 회의 준비 사항 포함"
                  }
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
                    진행완료 {liveCounts.completed} · 진행예정 {liveCounts.planned}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 mb-2.5">
                  날짜가 지난 일정은 진행완료, 아직 지나지 않은 일정은 진행예정으로 자동 분류됩니다.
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

                          <span
                            className={`px-2 py-1 text-[11px] font-bold rounded border shrink-0 flex items-center gap-1 whitespace-nowrap ${meta.bgClass} ${meta.textClass}`}
                          >
                            {effectiveStatus === "completed" ? (
                              <CheckCircle2 className="w-3 h-3" />
                            ) : (
                              <Circle className="w-3 h-3" />
                            )}
                            {meta.label}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </aside>
          )}

          {/* Right Document Preview / Editor Workspace */}
          <section
            className={`flex-1 flex flex-col min-w-0 min-h-0 transition-colors duration-200 ${
              isPaperSurface ? "bg-[#DED7C9]" : "bg-[#EEF1F5]"
            }`}
            style={
              isPaperSurface
                ? {
                    backgroundImage:
                      "radial-gradient(circle at 50% 0%, rgba(255, 250, 240, 0.55) 0%, rgba(214, 205, 189, 0.35) 62%, rgba(190, 179, 160, 0.45) 100%)",
                  }
                : undefined
            }
          >
            {/* Paper Texture & Handwriting Typography Control Bar (Always Available) */}
            <div className="bg-white/95 backdrop-blur-xs border-b border-slate-200 px-4 py-2 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
              <div className="flex flex-wrap items-center gap-3">
                {/* Paper Style Selector */}
                <div className="flex items-center gap-1.5">
                  <span className="text-[11.5px] font-semibold text-slate-500 flex items-center gap-1 whitespace-nowrap shrink-0">
                    <ScrollText className="w-3.5 h-3.5 text-amber-800" />
                    용지
                  </span>
                  <div className="flex items-center gap-0.5 p-0.5 bg-stone-100 rounded-lg border border-stone-200">
                    {(
                      [
                        { id: "paper", label: "리얼 종이" },
                        { id: "lined", label: "줄노트" },
                        { id: "plain", label: "일반 백지" },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setPaperStyle(opt.id)}
                        className={`px-2.5 py-1 text-[11.5px] font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                          paperStyle === opt.id
                            ? "bg-white text-stone-900 shadow-xs"
                            : "text-stone-600 hover:text-stone-900"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Font Style Selector */}
                <div className="flex items-center gap-1.5">
                  <span className="text-[11.5px] font-semibold text-slate-500 flex items-center gap-1 whitespace-nowrap shrink-0">
                    <PenTool className="w-3.5 h-3.5 text-[#1B4965]" />
                    글씨체
                  </span>
                  <div className="flex items-center gap-0.5 p-0.5 bg-stone-100 rounded-lg border border-stone-200">
                    {(
                      [
                        { id: "handwriting", label: "펜 손글씨" },
                        { id: "neatHand", label: "노트 손글씨" },
                        { id: "formal", label: "공식 서체" },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setFontStyle(opt.id)}
                        className={`px-2.5 py-1 text-[11.5px] font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                          fontStyle === opt.id
                            ? "bg-white text-stone-900 shadow-xs"
                            : "text-stone-600 hover:text-stone-900"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Action Toolbar when draft exists */}
              {draft && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {/* Preview / Edit Toggle */}
                  <div className="flex items-center gap-0.5 p-0.5 bg-slate-100 rounded-lg border border-slate-200 mr-1">
                    <button
                      type="button"
                      onClick={() => setViewMode("preview")}
                      className={`px-2.5 py-1 text-[11.5px] font-semibold rounded-md flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        viewMode === "preview"
                          ? "bg-white text-slate-900 shadow-xs"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      <Eye className="w-3.5 h-3.5" />
                      미리보기
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode("edit")}
                      className={`px-2.5 py-1 text-[11.5px] font-semibold rounded-md flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        viewMode === "edit"
                          ? "bg-white text-slate-900 shadow-xs"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      직접 편집
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={handleCopyReportImage}
                    disabled={isCapturingImage}
                    className="px-2.5 py-1.5 bg-white hover:bg-slate-50 disabled:opacity-50 border border-slate-300 text-slate-700 text-[11.5px] font-semibold rounded-lg flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    title="웹 화면 그대로(종이·손글씨 포함) 이미지로 복사"
                  >
                    {copiedType === "image" ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <ImageIcon className="w-3.5 h-3.5" />
                    )}
                    이미지 복사
                  </button>

                  <button
                    type="button"
                    onClick={handleDownloadReportImage}
                    disabled={isCapturingImage}
                    className="px-2.5 py-1.5 bg-white hover:bg-slate-50 disabled:opacity-50 border border-slate-300 text-slate-700 text-[11.5px] font-semibold rounded-lg flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    title="고해상도 PNG 이미지로 저장"
                  >
                    <Download className="w-3.5 h-3.5" />
                    이미지 저장
                  </button>

                  <button
                    type="button"
                    onClick={handleCopyPlainText}
                    className="px-2.5 py-1.5 bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 text-[11.5px] font-semibold rounded-lg flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {copiedType === "text" ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    텍스트
                  </button>

                  <button
                    type="button"
                    onClick={handlePrintPdf}
                    className="px-2.5 py-1.5 bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 text-[11.5px] font-semibold rounded-lg flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    인쇄 / PDF
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowEmailPanel((prev) => !prev)}
                    className={`px-2.5 py-1.5 text-[11.5px] font-semibold rounded-lg flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0 border ${
                      showEmailPanel
                        ? "bg-[#007AFF] text-white border-[#007AFF]"
                        : "bg-slate-900 hover:bg-slate-800 text-white border-slate-900"
                    }`}
                  >
                    <Mail className="w-3.5 h-3.5" />
                    이메일 발송
                  </button>
                </div>
              )}
            </div>

            {/* Inline Email Dispatch Bar */}
            {draft && showEmailPanel && (
              <div className="bg-slate-50 border-b border-slate-200 px-4 py-3 flex flex-col gap-2.5 shrink-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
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

                  {/* Email Format Selector: Exact Web Image HTML vs Text Table HTML */}
                  <div className="flex items-center gap-1.5">
                    <span className="text-[12px] font-bold text-slate-700">발송 형식:</span>
                    <div className="flex items-center gap-0.5 p-0.5 bg-slate-200/80 rounded-md">
                      <button
                        type="button"
                        onClick={() => setEmailDeliveryMode("image")}
                        className={`px-2.5 py-1 text-[11.5px] font-semibold rounded transition-colors cursor-pointer whitespace-nowrap ${
                          emailDeliveryMode === "image"
                            ? "bg-white text-slate-900 shadow-xs"
                            : "text-slate-600 hover:text-slate-900"
                        }`}
                      >
                        웹 화면 이미지 그대로
                      </button>
                      <button
                        type="button"
                        onClick={() => setEmailDeliveryMode("html")}
                        className={`px-2.5 py-1 text-[11.5px] font-semibold rounded transition-colors cursor-pointer whitespace-nowrap ${
                          emailDeliveryMode === "html"
                            ? "bg-white text-slate-900 shadow-xs"
                            : "text-slate-600 hover:text-slate-900"
                        }`}
                      >
                        텍스트 표 HTML
                      </button>
                    </div>
                  </div>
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
                    {isSendingEmail
                      ? emailDeliveryMode === "image"
                        ? "이미지 캡처·발송 중..."
                        : "발송 중..."
                      : "보고서 발송"}
                  </button>
                </div>
                <p className="text-[11px] text-slate-500">
                  {emailDeliveryMode === "image"
                    ? "현재 화면의 종이 질감·손글씨·굵은 강조가 그대로 담긴 고해상도 이미지를 HTML 메일 본문에 삽입해 발송합니다."
                    : recipientMode === "all"
                      ? `등록된 동반성장부 부서원 ${members.filter((m) => m.email).length}명 전원에게 개별 발송됩니다.`
                      : `입력된 이메일 주소(${selectedEmail.trim() || "미입력"})로 발송됩니다. 다른 주소로 받으려면 직접 수정하세요.`}
                </p>
              </div>
            )}

            {/* Main Viewport Content */}
            <div className="flex-1 overflow-auto p-3 sm:p-6 pb-14 custom-scrollbar">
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
                <div
                  className={`max-w-[880px] mx-auto border p-8 sm:p-10 space-y-6 animate-pulse ${
                    isPaperSurface ? "rounded-xs" : "bg-white border-slate-200 rounded-lg"
                  }`}
                  style={readyPaperInlineStyle}
                >
                  <div className="h-1.5 bg-stone-300/60 rounded w-full" />
                  <div className="flex justify-between items-start gap-6">
                    <div className="space-y-2.5 flex-1">
                      <div className="h-3 bg-stone-300/60 rounded w-40" />
                      <div className="h-7 bg-stone-300/60 rounded w-3/4" />
                      <div className="h-3.5 bg-stone-300/40 rounded w-1/2" />
                    </div>
                    <div className="w-48 h-16 bg-stone-200/50 rounded border border-stone-300/60" />
                  </div>
                  <div className="grid grid-cols-4 gap-3">
                    <div className="h-16 bg-stone-200/45 rounded" />
                    <div className="h-16 bg-stone-200/45 rounded" />
                    <div className="h-16 bg-stone-200/45 rounded" />
                    <div className="h-16 bg-stone-200/45 rounded" />
                  </div>
                  <div className="space-y-2">
                    <div className="h-4 bg-stone-300/60 rounded w-48" />
                    <div className="h-24 bg-stone-200/45 rounded w-full" />
                  </div>
                  <div className="space-y-2">
                    <div className="h-4 bg-stone-300/60 rounded w-44" />
                    <div className="h-32 bg-stone-200/45 rounded w-full" />
                  </div>
                </div>
              )}

              {/* Initial Empty / Ready State (Styled on Real Tactile Paper + Selected Font) */}
              {!isGenerating && !draft && (
                <div
                  className={`max-w-[780px] mx-auto border text-center my-4 transition-all duration-200 ${
                    isPaperSurface
                      ? `rounded-xs ${paperStyle === "lined" ? "pl-16 pr-8 py-10" : "p-9 sm:p-11"}`
                      : "bg-white border-slate-200 rounded-xl p-8 sm:p-10"
                  } ${readyFontClass}`}
                  style={readyPaperInlineStyle}
                >
                  {isPaperSurface && (
                    <div className="border-t-2 border-b border-[#16324F]/75 h-[5px] mb-7" />
                  )}

                  <div
                    className={`w-12 h-12 rounded-xl flex items-center justify-center mx-auto mb-4 ${
                      isPaperSurface
                        ? "bg-[#16324F]/10 text-[#16324F] border border-[#C8BCAE]"
                        : "bg-slate-100 text-[#0A2540]"
                    }`}
                  >
                    <CalendarIcon className="w-6 h-6" />
                  </div>
                  <h3
                    className={`font-bold mb-2 ${
                      isPaperSurface ? "text-[#16324F]" : "text-slate-900"
                    } ${
                      fontStyle === "handwriting"
                        ? "text-[37px] leading-tight"
                        : fontStyle === "neatHand"
                          ? "text-[29px] leading-tight"
                          : "text-[19px]"
                    }`}
                  >
                    공식 업무 보고서 초안 준비 완료
                  </h3>
                  <p
                    className={`max-w-xl mx-auto leading-relaxed mb-7 font-normal ${
                      isPaperSurface ? "text-[#1E1A16]" : "text-slate-600"
                    } ${
                      fontStyle === "handwriting"
                        ? "text-[24px]"
                        : fontStyle === "neatHand"
                          ? "text-[20px]"
                          : "text-[14.5px]"
                    }`}
                  >
                    좌측에서{" "}
                    <strong
                      className="font-bold"
                      style={
                        fontStyle === "handwriting"
                          ? { WebkitTextStroke: "0.3px currentColor" }
                          : undefined
                      }
                    >
                      기준일과 일정 현황(진행완료 · 진행예정)
                    </strong>
                    을 확인한 뒤 버튼을 누르면, 결재란·성과 요약·진행완료/진행예정 표·후속 계획이 포함된{" "}
                    <strong
                      className="font-bold"
                      style={
                        fontStyle === "handwriting"
                          ? { WebkitTextStroke: "0.3px currentColor" }
                          : undefined
                      }
                    >
                      공식 보고서 초안
                    </strong>
                    을 AI가 작성합니다.
                  </p>

                  <div className="grid grid-cols-3 gap-3 max-w-md mx-auto mb-7 text-center">
                    <div
                      className={`border rounded p-3 ${
                        isPaperSurface
                          ? "border-[#BFB29E] bg-[#8A765C]/[0.06]"
                          : "border-slate-200 bg-slate-50 rounded-lg"
                      }`}
                    >
                      <div
                        className={`font-bold ${
                          isPaperSurface ? "text-[#3E372F]" : "text-slate-500"
                        } ${fontStyle === "handwriting" ? "text-[20px]" : fontStyle === "neatHand" ? "text-[17px]" : "text-[12px]"}`}
                      >
                        전체 대상
                      </div>
                      <div
                        className={`font-bold tabular-nums mt-0.5 ${
                          isPaperSurface ? "text-[#16324F]" : "text-slate-900"
                        } ${fontStyle === "handwriting" ? "text-[33px]" : fontStyle === "neatHand" ? "text-[28px]" : "text-[21px]"}`}
                      >
                        {liveCounts.total}건
                      </div>
                    </div>
                    <div
                      className={`border rounded p-3 ${
                        isPaperSurface
                          ? "border-[#166534]/35 bg-[#168A48]/[0.07]"
                          : "border-emerald-200 bg-emerald-50/50 rounded-lg"
                      }`}
                    >
                      <div
                        className={`font-bold text-emerald-800 ${
                          fontStyle === "handwriting" ? "text-[20px]" : fontStyle === "neatHand" ? "text-[17px]" : "text-[12px]"
                        }`}
                      >
                        진행완료
                      </div>
                      <div
                        className={`font-bold text-emerald-700 tabular-nums mt-0.5 ${
                          fontStyle === "handwriting" ? "text-[33px]" : fontStyle === "neatHand" ? "text-[28px]" : "text-[21px]"
                        }`}
                      >
                        {liveCounts.completed}건
                      </div>
                    </div>
                    <div
                      className={`border rounded p-3 ${
                        isPaperSurface
                          ? "border-[#1E40AF]/35 bg-[#1D4ED8]/[0.065]"
                          : "border-blue-200 bg-blue-50/50 rounded-lg"
                      }`}
                    >
                      <div
                        className={`font-bold text-blue-800 ${
                          fontStyle === "handwriting" ? "text-[20px]" : fontStyle === "neatHand" ? "text-[17px]" : "text-[12px]"
                        }`}
                      >
                        진행예정
                      </div>
                      <div
                        className={`font-bold text-blue-700 tabular-nums mt-0.5 ${
                          fontStyle === "handwriting" ? "text-[33px]" : fontStyle === "neatHand" ? "text-[28px]" : "text-[21px]"
                        }`}
                      >
                        {liveCounts.planned}건
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleGenerateReport}
                    className="font-hd px-6 py-2.5 bg-[#0A2540] hover:bg-[#13385e] text-white text-[14px] font-bold rounded-lg transition-colors inline-flex items-center gap-2 cursor-pointer"
                  >
                    <Sparkles className="w-4 h-4" />
                    AI 보고서 초안 생성하기
                  </button>
                </div>
              )}

              {/* Rendered Official Report Preview */}
              {!isGenerating && draft && viewMode === "preview" && (
                <div
                  className={`mx-auto ${readyFontClass}`}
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
                      **강조할 내용**으로 감싸면 미리보기·PDF에서 굵게 표시됩니다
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
                        작성자 (선택)
                      </label>
                      <input
                        type="text"
                        value={draft.authorName}
                        onChange={(e) => updateDraftField("authorName", e.target.value)}
                        placeholder="미입력 시 표시 안 함"
                        className="w-full border border-slate-300 rounded-lg px-3 py-2 text-[13.5px] text-slate-900 placeholder:text-slate-400"
                      />
                    </div>
                  </div>

                  {/* 1. Executive Summary & Highlights */}
                  <div className="space-y-3">
                    <label className="block text-[13px] font-bold text-[#0A2540]">
                      1. {draft.reportType === "weekly" ? "금주 종합 요약 (Weekly Summary)" : "금일 핵심 요약 (Daily Summary)"}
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

                  {/* 2. Period Tasks (Completed + Planned Unified) */}
                  <div className="space-y-2.5 pt-3 border-t border-slate-200">
                    <label className="block text-[13px] font-bold text-[#0A2540]">
                      2. {draft.reportType === "weekly" ? "금주 업무 추진 현황" : "금일 업무 현황"} ({draft.completedTasks.length + draft.inProgressTasks.length}건)
                    </label>
                    {draft.completedTasks.length === 0 && draft.inProgressTasks.length === 0 ? (
                      <div className="text-[12px] text-slate-500 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2.5">
                        등록된 업무 없음
                      </div>
                    ) : (
                      <>
                        {draft.completedTasks.map((t) => (
                          <div
                            key={t.id}
                            className="bg-emerald-50/40 border border-emerald-200 rounded-lg p-3 space-y-1.5"
                          >
                            <div className="text-[12px] font-bold text-slate-800 flex items-center gap-2">
                              <span className="px-1.5 py-0.5 text-[10.5px] font-bold bg-emerald-100 text-emerald-700 rounded">
                                진행완료
                              </span>
                              <span>
                                [{t.teamName}] {t.title} · {t.assignee}
                              </span>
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
                        {draft.inProgressTasks.map((t) => (
                          <div
                            key={t.id}
                            className="bg-blue-50/35 border border-blue-200 rounded-lg p-3 space-y-1.5"
                          >
                            <div className="text-[12px] font-bold text-slate-800 flex items-center gap-2">
                              <span className="px-1.5 py-0.5 text-[10.5px] font-bold bg-blue-100 text-blue-700 rounded">
                                진행예정
                              </span>
                              <span>
                                [{t.teamName}] {t.title} · {t.assignee}
                              </span>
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
                      </>
                    )}
                  </div>

                  {/* Optional Issues & Cooperation Requests */}
                  <div className="space-y-2.5 pt-3 border-t border-slate-200">
                    <div className="flex items-center justify-between">
                      <div>
                        <label className="block text-[13px] font-bold text-[#0A2540]">
                          {draft.reportType === "weekly"
                            ? "주요 이슈 및 협조 요청"
                            : "특이사항 및 협조 요청"}
                        </label>
                        <p className="text-[11px] text-slate-500">
                          실제 이슈·협조 사항이 있을 때만 보고서에 표시됩니다 (없으면 생략)
                        </p>
                      </div>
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
                      {draft.reportType === "weekly" ? "주간 종합 의견" : "금일 종합 의견"}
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
