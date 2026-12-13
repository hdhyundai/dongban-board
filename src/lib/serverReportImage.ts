import fs from "fs";
import path from "path";
import satori from "satori";
import { Resvg } from "@resvg/resvg-js";
import sharp from "sharp";
import {
  AIReportDraft,
  ReportFontStyle,
  ReportPaperStyle,
  ReportTaskItem,
  TEAM_COLOR_MAP,
  cleanReportText,
  dedupeExecutiveSection,
  enforceReportConciseStyle,
  ensureDetailHyphens,
  formatPureDateString,
  normalizeSentenceDates,
  parseListLine,
  stripEmphasisMarkers,
} from "./reportTemplate";

// Safely resolve default exports in both ESM (tsx dev) and CJS (esbuild dist/server.cjs prod)
function resolveDefaultFn<T extends (...args: any[]) => any>(mod: any, name: string): T {
  if (typeof mod === "function") return mod as T;
  if (typeof mod?.default === "function") return mod.default as T;
  if (typeof mod?.default?.default === "function") return mod.default.default as T;
  throw new Error(`${name} export could not be resolved as a function (typeof=${typeof mod})`);
}

type VNode =
  | string
  | {
      type: string;
      props: Record<string, any>;
    };

function h(
  type: string,
  style: Record<string, any>,
  children?: VNode | VNode[] | null,
  extraProps?: Record<string, any>
): VNode {
  const flatChildren =
    children == null
      ? undefined
      : Array.isArray(children)
        ? children.filter((c) => c !== null && c !== undefined && c !== "")
        : children;
  return {
    type,
    props: {
      ...(extraProps || {}),
      style,
      ...(flatChildren !== undefined ? { children: flatChildren } : {}),
    },
  };
}

interface LoadedHandwritingFonts {
  nanumPen: ArrayBuffer;
  gaeguRegular: ArrayBuffer;
  gaeguBold: ArrayBuffer;
}

interface LoadedFormalFonts {
  notoRegular: ArrayBuffer;
  notoBold: ArrayBuffer;
}

let cachedHandwritingFontsPromise: Promise<LoadedHandwritingFonts> | null = null;
let cachedFormalFontsPromise: Promise<LoadedFormalFonts> | null = null;
let cachedPaperTextureDataUri: string | null = null;

async function fetchGoogleFontTtfUrls(cssUrl: string): Promise<string[]> {
  const res = await fetch(cssUrl, {
    headers: { "User-Agent": "node-fetch" },
  });
  if (!res.ok) {
    throw new Error(`Failed to fetch font CSS (${res.status}): ${cssUrl}`);
  }
  const css = await res.text();
  return [...css.matchAll(/url\((https:\/\/[^)]+\.ttf)\)/g)].map((m) => m[1]);
}

async function fetchBinaryBuffer(url: string): Promise<ArrayBuffer> {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed to download font binary (${res.status}): ${url}`);
  }
  return await res.arrayBuffer();
}

async function loadFormalFonts(): Promise<LoadedFormalFonts> {
  if (!cachedFormalFontsPromise) {
    cachedFormalFontsPromise = (async () => {
      const notoUrls = await fetchGoogleFontTtfUrls(
        "https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@400;700"
      ).catch(() => [
        "https://fonts.gstatic.com/s/notosanskr/v40/PbyxFmXiEBPT4ITbgNA5Cgms3VYcOA-vvnIzzuoyeLQ.ttf",
        "https://fonts.gstatic.com/s/notosanskr/v40/PbyxFmXiEBPT4ITbgNA5Cgms3VYcOA-vvnIzzg01eLQ.ttf",
      ]);

      const notoRegUrl =
        notoUrls[0] ||
        "https://fonts.gstatic.com/s/notosanskr/v40/PbyxFmXiEBPT4ITbgNA5Cgms3VYcOA-vvnIzzuoyeLQ.ttf";
      const notoBoldUrl =
        notoUrls[1] ||
        notoUrls[0] ||
        "https://fonts.gstatic.com/s/notosanskr/v40/PbyxFmXiEBPT4ITbgNA5Cgms3VYcOA-vvnIzzg01eLQ.ttf";

      const [notoRegular, notoBold] = await Promise.all([
        fetchBinaryBuffer(notoRegUrl),
        fetchBinaryBuffer(notoBoldUrl),
      ]);

      return { notoRegular, notoBold };
    })().catch((err) => {
      cachedFormalFontsPromise = null;
      throw err;
    });
  }
  return cachedFormalFontsPromise;
}

async function loadKoreanHandwritingFonts(): Promise<LoadedHandwritingFonts> {
  if (!cachedHandwritingFontsPromise) {
    cachedHandwritingFontsPromise = (async () => {
      const [nanumUrls, gaeguUrls] = await Promise.all([
        fetchGoogleFontTtfUrls(
          "https://fonts.googleapis.com/css2?family=Nanum+Pen+Script"
        ).catch(() => [
          "https://fonts.gstatic.com/s/nanumpenscript/v25/daaDSSYiLGqEal3MvdA_FOL_3FkN2z4.ttf",
        ]),
        fetchGoogleFontTtfUrls(
          "https://fonts.googleapis.com/css2?family=Gaegu:wght@400;700"
        ).catch(() => [
          "https://fonts.gstatic.com/s/gaegu/v23/TuGfUVB6Up9NU6ZL.ttf",
          "https://fonts.gstatic.com/s/gaegu/v23/TuGSUVB6Up9NU573jvw7.ttf",
        ]),
      ]);

      const nanumUrl =
        nanumUrls[0] ||
        "https://fonts.gstatic.com/s/nanumpenscript/v25/daaDSSYiLGqEal3MvdA_FOL_3FkN2z4.ttf";
      const gaeguRegUrl =
        gaeguUrls[0] ||
        "https://fonts.gstatic.com/s/gaegu/v23/TuGfUVB6Up9NU6ZL.ttf";
      const gaeguBoldUrl =
        gaeguUrls[1] ||
        gaeguUrls[0] ||
        "https://fonts.gstatic.com/s/gaegu/v23/TuGSUVB6Up9NU573jvw7.ttf";

      const [nanumPen, gaeguRegular, gaeguBold] = await Promise.all([
        fetchBinaryBuffer(nanumUrl),
        fetchBinaryBuffer(gaeguRegUrl),
        fetchBinaryBuffer(gaeguBoldUrl),
      ]);

      return { nanumPen, gaeguRegular, gaeguBold };
    })().catch((err) => {
      cachedHandwritingFontsPromise = null;
      throw err;
    });
  }
  return cachedHandwritingFontsPromise;
}

function getPaperTextureDataUri(): string | null {
  if (cachedPaperTextureDataUri !== null) return cachedPaperTextureDataUri;
  const candidatePaths = [
    path.resolve(process.cwd(), "src/assets/images/report_paper_texture_1796862397432.jpg"),
    path.resolve(process.cwd(), "dist/assets/report_paper_texture_1796862397432.jpg"),
  ];
  try {
    const distAssetsDir = path.resolve(process.cwd(), "dist/assets");
    if (fs.existsSync(distAssetsDir)) {
      const hashedTexture = fs
        .readdirSync(distAssetsDir)
        .find((f) => f.startsWith("report_paper_texture_") && /\.(?:jpg|jpeg|png)$/i.test(f));
      if (hashedTexture) {
        candidatePaths.push(path.join(distAssetsDir, hashedTexture));
      }
    }
  } catch {
    // ignore scan errors
  }
  for (const p of candidatePaths) {
    try {
      if (fs.existsSync(p)) {
        const buf = fs.readFileSync(p);
        cachedPaperTextureDataUri = `data:image/jpeg;base64,${buf.toString("base64")}`;
        return cachedPaperTextureDataUri;
      }
    } catch {
      // try next
    }
  }
  return null;
}

const TEAM_COLOR_BY_NAME: Record<string, string> = {
  부서공지: "#64748B",
  담당임원: "#DC2626",
  부서장: "#4F46E5",
  기획과: "#0284C7",
  지원과: "#16A34A",
  인력지원과: "#D97706",
  협력과: "#9333EA",
  동반성장부: "#0A2540",
};

const KNOWN_TEAM_NAMES = [
  "인력지원과",
  "동반성장부",
  "부서공지",
  "담당임원",
  "부서장",
  "기획과",
  "지원과",
  "협력과",
];

function getTeamColor(teamId?: string, teamName?: string): string {
  if (teamId && TEAM_COLOR_MAP[teamId]) return TEAM_COLOR_MAP[teamId];
  if (teamName) {
    const clean = teamName.trim();
    if (TEAM_COLOR_BY_NAME[clean]) return TEAM_COLOR_BY_NAME[clean];
    for (const key of KNOWN_TEAM_NAMES) {
      if (clean.includes(key)) return TEAM_COLOR_BY_NAME[key] || "#0A2540";
    }
  }
  return "#0A2540";
}

function parseOwner(
  rawOwner: string | undefined | null,
  teamHint?: string,
  ownerToTeamMap?: Map<string, string>
): { team: string; person: string } {
  const cleanOwner = String(rawOwner || "").trim();
  const cleanTeam = String(teamHint || "").trim();
  if (cleanTeam) {
    let person = cleanOwner;
    if (person === "-" || person === cleanTeam) person = "";
    else if (person.startsWith(cleanTeam)) {
      person = person
        .slice(cleanTeam.length)
        .replace(/^[\s/·:\-,(]+/, "")
        .replace(/\)$/, "")
        .trim();
    }
    return { team: cleanTeam, person };
  }
  if (!cleanOwner || cleanOwner === "-") return { team: "", person: "-" };
  for (const known of KNOWN_TEAM_NAMES) {
    if (cleanOwner === known) return { team: known, person: "" };
    if (cleanOwner.startsWith(known)) {
      const rest = cleanOwner
        .slice(known.length)
        .replace(/^[\s/·:\-,(]+/, "")
        .replace(/\)$/, "")
        .trim();
      return { team: known, person: rest };
    }
  }
  if (ownerToTeamMap) {
    const mapped = ownerToTeamMap.get(cleanOwner);
    if (mapped) return { team: mapped, person: cleanOwner };
  }
  return { team: "", person: cleanOwner };
}

function formatSentence(str: string | undefined | null): string {
  return enforceReportConciseStyle(normalizeSentenceDates(cleanReportText(str)));
}

function toShortSlashDate(raw: string | undefined | null): string {
  const clean = cleanReportText(raw).replace(/[-.]/g, "/");
  if (!clean) return "";
  const fullMatch = clean.match(/^(?:19|20)\d{2}\/(\d{1,2}\/\d{1,2})$/);
  if (fullMatch) return fullMatch[1];
  return clean.length >= 10 && clean[4] === "/" ? clean.slice(5) : clean;
}

function formatTaskScheduleParts(task: ReportTaskItem): {
  datePart: string;
  timePart: string;
} {
  const startShort = toShortSlashDate(task.startDate);
  const endShort = toShortSlashDate(task.endDate);
  const datePart =
    startShort && startShort === endShort
      ? startShort
      : startShort && endShort
        ? `${startShort} ~ ${endShort}`
        : startShort || endShort;
  const startTime = cleanReportText(task.startTime);
  const endTime = cleanReportText(task.endTime);
  const timePart =
    startTime && endTime ? `${startTime}~${endTime}` : startTime || "";
  return { datePart, timePart };
}

const EXPLICIT_BOLD_SPLIT_RE = /(\*\*[^*\n]+?\*\*)/g;
const STRUCTURAL_LEADIN_RE =
  /^(\[(?:긴급|중요|필수|핵심|협조|지연|주의|결재|마감|보고)[^\]\n]{0,10}\]|(?:주요안건|핵심사항|핵심내용|협조요청|조치사항|대응방안|추진내용|추진목적|유의사항|특이사항|결론|비고|대상|목적):)(\s*.*)$/;

interface TypographyTheme {
  bodyFont: string;
  boldFont: string;
  bodySizeOffset: number;
  inkPrimary: string;
  inkSecondary: string;
  inkMuted: string;
  borderColor: string;
  borderStrong: string;
  zebraBg: string;
  metaBg: string;
  cardBg: string;
  emptyBg: string;
  themeAccent: string;
  themeSubAccent: string;
  tableHeaderBg: string;
  subHeaderBg: string;
  upcomingHeaderBg: string;
  tableHeaderText: string;
  isPaper: boolean;
}

/**
 * Renders an inline rich string honoring **bold key points** and structural lead-in tags
 * using Satori-safe inline spans wrapped inside a flex-wrap row.
 */
function renderRichTextLine(
  rawText: string,
  fontSize: number,
  color: string,
  typo: TypographyTheme,
  allowLeadIn = true
): VNode {
  const text = String(rawText || "");
  const segments: Array<{ text: string; bold: boolean }> = [];

  if (/\*\*[^*\n]+?\*\*/.test(text)) {
    for (const part of text.split(EXPLICIT_BOLD_SPLIT_RE)) {
      if (!part) continue;
      if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
        segments.push({ text: part.slice(2, -2), bold: true });
      } else {
        segments.push({ text: part, bold: false });
      }
    }
  } else if (allowLeadIn) {
    const m = STRUCTURAL_LEADIN_RE.exec(text);
    if (m) {
      segments.push({ text: m[1], bold: true });
      if (m[2]) segments.push({ text: m[2], bold: false });
    } else {
      segments.push({ text, bold: false });
    }
  } else {
    segments.push({ text, bold: false });
  }

  if (segments.length === 1 && !segments[0].bold) {
    return h(
      "div",
      {
        display: "flex",
        fontFamily: typo.bodyFont,
        fontSize,
        fontWeight: 400,
        color,
        lineHeight: 1.48,
        wordBreak: "keep-all",
      },
      segments[0].text
    );
  }

  // Render inline rich text using nested spans inside a flex-wrap container
  // Split non-bold and bold spans into word-friendly runs so Satori wraps lines naturally
  const tokens: VNode[] = [];
  for (const seg of segments) {
    const words = seg.text.split(/(\s+)/).filter(Boolean);
    for (const w of words) {
      if (/^\s+$/.test(w)) {
        tokens.push(
          h(
            "span",
            {
              display: "flex",
              fontFamily: typo.bodyFont,
              fontSize,
              lineHeight: 1.48,
              whiteSpace: "pre",
            },
            " "
          )
        );
      } else if (seg.bold) {
        tokens.push(
          h(
            "span",
            {
              display: "flex",
              fontFamily: typo.boldFont,
              fontSize: Math.round((fontSize + typo.bodySizeOffset) * 10) / 10,
              fontWeight: 700,
              color: typo.inkPrimary,
              lineHeight: 1.48,
            },
            w
          )
        );
      } else {
        tokens.push(
          h(
            "span",
            {
              display: "flex",
              fontFamily: typo.bodyFont,
              fontSize,
              fontWeight: 400,
              color,
              lineHeight: 1.48,
            },
            w
          )
        );
      }
    }
  }

  return h(
    "div",
    {
      display: "flex",
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "baseline",
      width: "100%",
      lineHeight: 1.48,
    },
    tokens
  );
}

function renderMultilineBlocks(
  rawText: string,
  fontSize: number,
  color: string,
  typo: TypographyTheme
): VNode {
  const cleaned = cleanReportText(rawText);
  if (!cleaned || cleaned === "-") {
    return h("div", { display: "flex", fontFamily: typo.bodyFont, fontSize, color }, "-");
  }
  const lines = cleaned.split("\n").filter((l) => l.trim() !== "");
  if (lines.length === 0) {
    return h("div", { display: "flex", fontFamily: typo.bodyFont, fontSize, color }, "-");
  }

  let hasSeenHyphen = false;

  return h(
    "div",
    {
      display: "flex",
      flexDirection: "column",
      width: "100%",
      gap: 3,
    },
    lines.map((line) => {
      const trimmed = line.trim();
      if (trimmed === "-") {
        return h("div", { display: "flex", fontFamily: typo.bodyFont, fontSize, color }, "-");
      }
      const parsed = parseListLine(trimmed);
      if (parsed.kind === "hyphen") {
        hasSeenHyphen = true;
        return h(
          "div",
          {
            display: "flex",
            flexDirection: "row",
            alignItems: "flex-start",
            width: "100%",
          },
          [
            h(
              "div",
              {
                display: "flex",
                width: 14,
                flexShrink: 0,
                fontFamily: typo.boldFont,
                fontSize: fontSize - 1,
                fontWeight: 700,
                color: typo.themeAccent,
                lineHeight: 1.48,
              },
              "-"
            ),
            h(
              "div",
              { display: "flex", flex: 1, minWidth: 0 },
              renderRichTextLine(parsed.body, fontSize, color, typo, true)
            ),
          ]
        );
      }
      if (parsed.kind === "sub") {
        const markerWidth = Math.max(16, parsed.marker.length * 10 + 6);
        return h(
          "div",
          {
            display: "flex",
            flexDirection: "row",
            alignItems: "flex-start",
            width: "100%",
            paddingLeft: hasSeenHyphen ? 14 : 0,
          },
          [
            h(
              "div",
              {
                display: "flex",
                width: markerWidth,
                flexShrink: 0,
                fontFamily: typo.bodyFont,
                fontSize: fontSize - 1,
                fontWeight: 400,
                color: typo.inkMuted,
                lineHeight: 1.48,
              },
              parsed.marker
            ),
            h(
              "div",
              { display: "flex", flex: 1, minWidth: 0 },
              renderRichTextLine(parsed.body, fontSize, color, typo, true)
            ),
          ]
        );
      }
      return renderRichTextLine(parsed.body, fontSize, color, typo, true);
    })
  );
}

/**
 * Renders an AIReportDraft directly on the server into a high-resolution PNG Buffer
 * matching the web preview (real cotton paper texture, Korean handwriting font, bold headings
 * & key points, approval box, KPI cards, and structured tables).
 */
export async function renderReportDraftToImageBuffer(
  draft: AIReportDraft,
  options: {
    paperStyle?: ReportPaperStyle;
    fontStyle?: ReportFontStyle;
  } = {}
): Promise<{ buffer: Buffer; mimeType: "image/jpeg" | "image/png" }> {
  const { paperStyle = "paper", fontStyle = "formal" } = options;
  const isFormal = fontStyle === "formal";
  const satoriFonts = isFormal
    ? await loadFormalFonts().then((f) => [
        {
          name: "Noto Sans KR",
          data: f.notoRegular,
          weight: 400 as const,
          style: "normal" as const,
        },
        {
          name: "Noto Sans KR",
          data: f.notoBold,
          weight: 700 as const,
          style: "normal" as const,
        },
      ])
    : await loadKoreanHandwritingFonts().then((f) => [
        {
          name: "Nanum Pen Script",
          data: f.nanumPen,
          weight: 400 as const,
          style: "normal" as const,
        },
        {
          name: "Gaegu",
          data: f.gaeguRegular,
          weight: 400 as const,
          style: "normal" as const,
        },
        {
          name: "Gaegu",
          data: f.gaeguBold,
          weight: 700 as const,
          style: "normal" as const,
        },
      ]);
  const paperTextureUri = getPaperTextureDataUri();

  const isWeekly = draft.reportType === "weekly";
  const isPaper = paperStyle === "paper" || paperStyle === "lined";

  // Formal uses crisp corporate Noto Sans KR (400/700); handwriting pairs Nanum Pen Script / Gaegu
  const bodyFont = isFormal
    ? "Noto Sans KR"
    : fontStyle === "neatHand"
      ? "Gaegu"
      : "Nanum Pen Script";
  const boldFont = isFormal ? "Noto Sans KR" : "Gaegu";
  const bodyScale = isFormal ? 0.67 : fontStyle === "neatHand" ? 0.84 : 1.0;
  const headingScale = isFormal ? 0.80 : 1.0;
  const bsz = (penPx: number) => Math.round((penPx * bodyScale + 4) * 10) / 10;
  const hsz = (gaeguPx: number) => Math.round((gaeguPx * headingScale + 4) * 10) / 10;

  const typo: TypographyTheme = {
    bodyFont,
    boldFont,
    bodySizeOffset: fontStyle === "handwriting" ? -1.5 : 0,
    inkPrimary: isPaper ? "#12100E" : "#0F172A",
    inkSecondary: isPaper ? "#1E1A16" : "#334155",
    inkMuted: isPaper ? "#3E372F" : "#64748B",
    borderColor: isPaper ? "#BFB29E" : "#CBD5E1",
    borderStrong: isPaper ? "#8E806D" : "#94A3B8",
    zebraBg: isPaper ? "rgba(138, 118, 92, 0.065)" : "#F8FAFC",
    metaBg: isPaper ? "rgba(138, 118, 92, 0.13)" : "#F1F5F9",
    cardBg: isPaper ? "rgba(244, 236, 222, 0.62)" : "#F8FAFC",
    emptyBg: isPaper ? "rgba(138, 118, 92, 0.05)" : "#F8FAFC",
    themeAccent: isPaper
      ? isWeekly
        ? "#16324F"
        : "#1B4965"
      : isWeekly
        ? "#0A2540"
        : "#0369A1",
    themeSubAccent: isPaper
      ? isWeekly
        ? "#1E6B47"
        : "#266182"
      : isWeekly
        ? "#008C45"
        : "#0284C7",
    tableHeaderBg: isPaper
      ? isWeekly
        ? "rgba(22, 50, 79, 0.92)"
        : "rgba(27, 73, 101, 0.92)"
      : isWeekly
        ? "#0A2540"
        : "#0C4A6E",
    subHeaderBg: isPaper
      ? isWeekly
        ? "rgba(62, 56, 48, 0.90)"
        : "rgba(38, 60, 84, 0.90)"
      : isWeekly
        ? "#334155"
        : "#1E3A5F",
    upcomingHeaderBg: isPaper
      ? isWeekly
        ? "rgba(24, 82, 62, 0.90)"
        : "rgba(42, 52, 66, 0.90)"
      : isWeekly
        ? "#065F46"
        : "#1E293B",
    tableHeaderText: isPaper ? "#FBF7EE" : "#FFFFFF",
    isPaper,
  };

  const allPeriodTasks: ReportTaskItem[] = [
    ...draft.completedTasks.map((t) => ({ ...t, status: "completed" as const })),
    ...draft.inProgressTasks.map((t) => ({ ...t, status: "todo" as const })),
  ];

  const ownerToTeamMap = new Map<string, string>();
  for (const task of [...allPeriodTasks, ...draft.upcomingTasks]) {
    const cleanAssignee = String(task.assignee || "").trim();
    const cleanTeam = String(task.teamName || "").trim();
    if (cleanAssignee && cleanAssignee !== "-" && cleanTeam) {
      ownerToTeamMap.set(cleanAssignee, cleanTeam);
    }
  }

  const reportBadge = isWeekly ? "주간 업무 보고서" : "일일 업무 보고서";
  const periodMetaLabel = isWeekly ? "대상 기간" : "기준 일자";
  const kpiLabels = isWeekly
    ? {
        total: "금주 전체 업무",
        completed: "금주 진행완료",
        planned: "금주 진행예정",
        rate: "주간 완료율 / 핵심",
      }
    : {
        total: "금일 전체 업무",
        completed: "금일 진행완료",
        planned: "금일 진행예정",
        rate: "금일 완료율 / 핵심",
      };

  const sectionLabels = isWeekly
    ? {
        summary: "1. 금주 종합 요약 (Weekly Summary)",
        tasks: `2. 금주 업무 추진 현황 (${allPeriodTasks.length}건)`,
        tasksColDetail: "주요 실적 및 추진 내용",
        tasksColTime: "기간 / 장소",
        tasksEmpty: "금주 등록된 업무 없음",
        upcoming: `차주 주요 일정 및 추진 계획 (${draft.upcomingTasks.length}건)`,
        upcomingColDetail: "차주 추진 내용",
        upcomingColTime: "차주 예정 일시",
        upcomingEmpty: "등록된 차주 주요 일정 없음",
        followUp: `주요 이슈 및 협조 요청 (${draft.followUps.length}건)`,
        followUpColItem: "이슈 / 안건",
        followUpColAction: "대응 방안 및 협조 요청",
        closing: "[주간 종합 의견]",
      }
    : {
        summary: "1. 금일 핵심 요약 (Daily Summary)",
        tasks: `2. 금일 업무 현황 (${allPeriodTasks.length}건)`,
        tasksColDetail: "주요 추진 내용",
        tasksColTime: "시간 / 장소",
        tasksEmpty: "금일 등록된 업무 없음",
        upcoming: `익일 주요 일정 (${draft.upcomingTasks.length}건)`,
        upcomingColDetail: "익일 추진 내용",
        upcomingColTime: "예정 일시",
        upcomingEmpty: "등록된 익일 주요 일정 없음",
        followUp: `특이사항 및 협조 요청 (${draft.followUps.length}건)`,
        followUpColItem: "특이사항 / 안건",
        followUpColAction: "조치 및 협조 사항",
        closing: "[금일 종합 의견]",
      };

  const formattedTitle = stripEmphasisMarkers(formatSentence(draft.reportTitle));
  const formattedPeriod = formatPureDateString(draft.periodLabel);
  const formattedGeneratedAt = formatPureDateString(draft.generatedAt);
  const rawSummary = formatSentence(draft.executiveSummary);
  const rawHighlights = draft.keyHighlights
    .map((item) => formatSentence(item).replace(/^[-·•▪‣*]\s+/, ""))
    .filter(Boolean);
  const {
    executiveSummary: formattedExecutiveSummary,
    keyHighlights: formattedHighlights,
  } = dedupeExecutiveSection(rawSummary, rawHighlights);
  const formattedClosingNote = formatSentence(draft.closingNote);
  const authorShort = cleanReportText(draft.authorName);

  // Reusable helpers
  const renderSectionHeading = (title: string): VNode =>
    h(
      "div",
      {
        display: "flex",
        width: "100%",
        fontFamily: typo.boldFont,
        fontSize: hsz(21),
        fontWeight: 700,
        color: typo.themeAccent,
        paddingBottom: 6,
        borderBottom: `2px solid ${typo.themeAccent}`,
        marginBottom: 10,
      },
      title
    );

  const renderOwnerCell = (
    team: string,
    person: string,
    teamId?: string
  ): VNode => {
    const color = getTeamColor(teamId, team);
    const items: VNode[] = [];
    if (team) {
      items.push(
        h(
          "div",
          {
            display: "flex",
            justifyContent: "center",
            fontFamily: typo.boldFont,
            fontSize: hsz(16),
            fontWeight: 700,
            color,
            lineHeight: 1.25,
          },
          team
        )
      );
    }
    if (person && person !== "-") {
      items.push(
        h(
          "div",
          {
            display: "flex",
            justifyContent: "center",
            fontFamily: typo.bodyFont,
            fontSize: bsz(21),
            fontWeight: 400,
            color: typo.inkPrimary,
            lineHeight: 1.25,
            marginTop: team ? 2 : 0,
          },
          person
        )
      );
    }
    if (items.length === 0) {
      items.push(
        h(
          "div",
          {
            display: "flex",
            justifyContent: "center",
            fontFamily: typo.bodyFont,
            fontSize: bsz(20),
            color: typo.inkMuted,
          },
          "-"
        )
      );
    }
    return h(
      "div",
      {
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        width: "100%",
      },
      items
    );
  };

  const renderTaskTable = (
    tasks: ReportTaskItem[],
    emptyText: string,
    showStatus: boolean,
    headerBg: string,
    detailColLabel: string,
    timeColLabel: string
  ): VNode => {
    const colWidths = showStatus
      ? ["12%", "15%", "23%", "33%", "17%"]
      : ["16%", "26%", "41%", "17%"];
    const headerLabels = showStatus
      ? ["구분", "담당", "업무명", detailColLabel, timeColLabel]
      : ["담당", "업무명", detailColLabel, timeColLabel];

    const headerRow = h(
      "div",
      {
        display: "flex",
        flexDirection: "row",
        width: "100%",
        backgroundColor: headerBg,
        borderTop: `1px solid ${headerBg}`,
        borderLeft: `1px solid ${headerBg}`,
        borderRight: `1px solid ${headerBg}`,
      },
      headerLabels.map((lbl, i) =>
        h(
          "div",
          {
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            width: colWidths[i],
            padding: "11px 8px",
            fontFamily: typo.boldFont,
            fontSize: hsz(17),
            fontWeight: 700,
            color: typo.tableHeaderText,
            borderRight:
              i < headerLabels.length - 1
                ? "1px solid rgba(255,255,255,0.18)"
                : "none",
          },
          lbl
        )
      )
    );

    const bodyRows: VNode[] =
      tasks.length === 0
        ? [
            h(
              "div",
              {
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                width: "100%",
                padding: "18px 14px",
                backgroundColor: typo.emptyBg,
                border: `1px solid ${typo.borderColor}`,
                fontFamily: typo.bodyFont,
                fontSize: bsz(22),
                color: typo.inkMuted,
              },
              emptyText
            ),
          ]
        : tasks.map((task, idx) => {
            const rowBg = idx % 2 === 1 ? typo.zebraBg : "transparent";
            const cleanedAi = cleanReportText(task.aiSummary);
            const cleanedDesc = cleanReportText(task.description);
            const rawDetail =
              cleanedAi && cleanedAi !== "-"
                ? cleanedAi
                : cleanedDesc || "-";
            const detailText =
              rawDetail === "-"
                ? "-"
                : ensureDetailHyphens(formatSentence(rawDetail));
            const titleText = formatSentence(task.title);
            const cleanLocation = formatPureDateString(task.location);
            const { datePart, timePart } = formatTaskScheduleParts(task);
            const owner = parseOwner(task.assignee, task.teamName);
            const isCompleted = task.status === "completed";

            const cells: VNode[] = [];
            let colIdx = 0;

            if (showStatus) {
              cells.push(
                h(
                  "div",
                  {
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    width: colWidths[colIdx++],
                    padding: "10px 6px",
                    borderRight: `1px solid ${typo.borderColor}`,
                  },
                  h(
                    "div",
                    {
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      padding: "2px 8px",
                      borderRadius: 4,
                      fontFamily: typo.boldFont,
                      fontSize: hsz(14),
                      fontWeight: 700,
                      color: isCompleted ? "#166534" : "#1E40AF",
                      backgroundColor: isCompleted
                        ? "rgba(22, 163, 74, 0.11)"
                        : "rgba(29, 78, 216, 0.10)",
                      border: `1px solid ${
                        isCompleted
                          ? "rgba(22, 101, 52, 0.42)"
                          : "rgba(30, 64, 175, 0.38)"
                      }`,
                    },
                    isCompleted ? "진행완료" : "진행예정"
                  )
                )
              );
            }

            // Owner cell
            cells.push(
              h(
                "div",
                {
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  width: colWidths[colIdx++],
                  padding: "10px 8px",
                  borderRight: `1px solid ${typo.borderColor}`,
                },
                renderOwnerCell(owner.team, owner.person, task.teamId)
              )
            );

            // Title cell
            const titleChildren: VNode[] = [];
            if (task.isFocus) {
              titleChildren.push(
                h(
                  "div",
                  {
                    display: "flex",
                    alignItems: "center",
                    marginBottom: 3,
                  },
                  h(
                    "div",
                    {
                      display: "flex",
                      padding: "1px 6px",
                      borderRadius: 3,
                      fontFamily: typo.boldFont,
                      fontSize: hsz(13),
                      fontWeight: 700,
                      color: "#9A3412",
                      backgroundColor: "rgba(217, 119, 6, 0.13)",
                      border: "1px solid rgba(180, 83, 9, 0.45)",
                    },
                    "핵심"
                  )
                )
              );
            }
            titleChildren.push(
              task.isFocus
                ? h(
                    "div",
                    {
                      display: "flex",
                      fontFamily: typo.boldFont,
                      fontSize: hsz(18),
                      fontWeight: 700,
                      color: typo.inkPrimary,
                      lineHeight: 1.4,
                    },
                    stripEmphasisMarkers(titleText)
                  )
                : renderRichTextLine(
                    titleText,
                    bsz(22),
                    typo.inkPrimary,
                    typo,
                    false
                  )
            );

            cells.push(
              h(
                "div",
                {
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "center",
                  width: colWidths[colIdx++],
                  padding: "10px 12px",
                  borderRight: `1px solid ${typo.borderColor}`,
                },
                titleChildren
              )
            );

            // Detail cell
            cells.push(
              h(
                "div",
                {
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "center",
                  width: colWidths[colIdx++],
                  padding: "10px 12px",
                  borderRight: `1px solid ${typo.borderColor}`,
                },
                renderMultilineBlocks(detailText, bsz(21), typo.inkSecondary, typo)
              )
            );

            // Time / Location cell
            const dateColor = typo.isPaper ? "#1B4D89" : "#1D4ED8";
            const timeColor = typo.isPaper ? "#0F766E" : "#0E7490";
            const timeChildren: VNode[] = [];
            if (datePart) {
              timeChildren.push(
                h(
                  "div",
                  {
                    display: "flex",
                    justifyContent: "center",
                    fontFamily: typo.boldFont,
                    fontSize: hsz(17.5),
                    fontWeight: 700,
                    color: dateColor,
                    lineHeight: 1.32,
                  },
                  datePart
                )
              );
            }
            if (timePart) {
              timeChildren.push(
                h(
                  "div",
                  {
                    display: "flex",
                    justifyContent: "center",
                    fontFamily: typo.boldFont,
                    fontSize: hsz(16),
                    fontWeight: 700,
                    color: timeColor,
                    lineHeight: 1.32,
                    marginTop: 2,
                  },
                  timePart
                )
              );
            }
            if (cleanLocation) {
              timeChildren.push(
                h(
                  "div",
                  {
                    display: "flex",
                    justifyContent: "center",
                    textAlign: "center",
                    fontFamily: typo.bodyFont,
                    fontSize: bsz(19),
                    fontWeight: 400,
                    color: typo.inkMuted,
                    lineHeight: 1.32,
                    marginTop: 3,
                  },
                  cleanLocation
                )
              );
            }
            cells.push(
              h(
                "div",
                {
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                  width: colWidths[colIdx++],
                  padding: "10px 8px",
                },
                timeChildren.length > 0
                  ? timeChildren
                  : h("div", { display: "flex", fontSize: bsz(19), color: typo.inkMuted }, "-")
              )
            );

            return h(
              "div",
              {
                display: "flex",
                flexDirection: "row",
                alignItems: "stretch",
                width: "100%",
                backgroundColor: rowBg,
                borderLeft: `1px solid ${typo.borderColor}`,
                borderRight: `1px solid ${typo.borderColor}`,
                borderBottom: `1px solid ${typo.borderColor}`,
              },
              cells
            );
          });

    return h(
      "div",
      { display: "flex", flexDirection: "column", width: "100%" },
      [headerRow, ...bodyRows]
    );
  };

  // Approval box (Weekly: 3-tier, Daily: 2-tier)
  const approvalCols = isWeekly ? ["담 당", "과 장", "부서장"] : ["작 성", "확 인"];
  const approvalBox = h(
    "div",
    {
      display: "flex",
      flexDirection: "column",
      width: isWeekly ? 246 : 180,
      flexShrink: 0,
      border: `1px solid ${typo.borderStrong}`,
    },
    [
      h(
        "div",
        {
          display: "flex",
          flexDirection: "row",
          width: "100%",
          backgroundColor: typo.metaBg,
          borderBottom: `1px solid ${typo.borderStrong}`,
        },
        approvalCols.map((lbl, i) =>
          h(
            "div",
            {
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flex: 1,
              padding: "5px 4px",
              fontFamily: typo.boldFont,
              fontSize: hsz(15),
              fontWeight: 700,
              color: typo.inkSecondary,
              borderRight:
                i < approvalCols.length - 1
                  ? `1px solid ${typo.borderStrong}`
                  : "none",
            },
            lbl
          )
        )
      ),
      h(
        "div",
        {
          display: "flex",
          flexDirection: "row",
          width: "100%",
          height: 44,
        },
        approvalCols.map((_, i) =>
          h(
            "div",
            {
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flex: 1,
              fontFamily: typo.bodyFont,
              fontSize: bsz(20),
              color: "#1D3557",
              borderRight:
                i < approvalCols.length - 1
                  ? `1px solid ${typo.borderStrong}`
                  : "none",
            },
            i === 0 && authorShort ? authorShort : ""
          )
        )
      ),
    ]
  );

  // Document metadata 2x2 grid
  const metaRow = (
    l1: string,
    v1: string,
    l2: string,
    v2: string,
    isFirst: boolean
  ): VNode =>
    h(
      "div",
      {
        display: "flex",
        flexDirection: "row",
        width: "100%",
        borderLeft: `1px solid ${typo.borderColor}`,
        borderRight: `1px solid ${typo.borderColor}`,
        borderBottom: `1px solid ${typo.borderColor}`,
        borderTop: isFirst ? `1px solid ${typo.borderColor}` : "none",
      },
      [
        h(
          "div",
          {
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            width: "16%",
            padding: "7px 8px",
            backgroundColor: typo.metaBg,
            fontFamily: typo.boldFont,
            fontSize: hsz(16),
            fontWeight: 700,
            color: typo.inkSecondary,
            borderRight: `1px solid ${typo.borderColor}`,
          },
          l1
        ),
        h(
          "div",
          {
            display: "flex",
            alignItems: "center",
            width: "34%",
            padding: "7px 10px",
            fontFamily: typo.bodyFont,
            fontSize: bsz(21),
            color: typo.inkPrimary,
            borderRight: `1px solid ${typo.borderColor}`,
          },
          v1
        ),
        h(
          "div",
          {
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            width: "16%",
            padding: "7px 8px",
            backgroundColor: typo.metaBg,
            fontFamily: typo.boldFont,
            fontSize: hsz(16),
            fontWeight: 700,
            color: typo.inkSecondary,
            borderRight: `1px solid ${typo.borderColor}`,
          },
          l2
        ),
        h(
          "div",
          {
            display: "flex",
            alignItems: "center",
            width: "34%",
            padding: "7px 10px",
            fontFamily: typo.bodyFont,
            fontSize: bsz(21),
            color: typo.inkPrimary,
          },
          v2
        ),
      ]
    );

  // KPI strip
  const kpiCards = [
    {
      label: kpiLabels.total,
      value: `${draft.metrics.total}건`,
      sub: "",
      bg: isPaper ? "rgba(138, 118, 92, 0.07)" : "#F8FAFC",
      labelColor: typo.inkMuted,
      valColor: typo.themeAccent,
    },
    {
      label: kpiLabels.completed,
      value: `${draft.metrics.completed}건`,
      sub: "",
      bg: isPaper ? "rgba(22, 138, 72, 0.08)" : "#F0FDF4",
      labelColor: "#166534",
      valColor: "#15803D",
    },
    {
      label: kpiLabels.planned,
      value: `${draft.metrics.inProgress}건`,
      sub: "",
      bg: isPaper ? "rgba(29, 78, 216, 0.07)" : "#EFF6FF",
      labelColor: "#1E40AF",
      valColor: "#1D4ED8",
    },
    {
      label: kpiLabels.rate,
      value: `${draft.metrics.completionRate}%`,
      sub: `(핵심 ${draft.metrics.focus})`,
      bg: isPaper ? "rgba(180, 83, 9, 0.08)" : "#FFFBEB",
      labelColor: "#92400E",
      valColor: "#B45309",
    },
  ];

  const kpiStrip = h(
    "div",
    {
      display: "flex",
      flexDirection: "row",
      width: "100%",
      border: `1px solid ${typo.borderColor}`,
      marginBottom: isWeekly && draft.teamSummaries.length > 0 ? 0 : 20,
    },
    kpiCards.map((c, idx) =>
      h(
        "div",
        {
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          flex: 1,
          padding: "10px 8px",
          backgroundColor: c.bg,
          borderRight: idx < kpiCards.length - 1 ? `1px solid ${typo.borderColor}` : "none",
        },
        [
          h(
            "div",
            {
              display: "flex",
              fontFamily: typo.boldFont,
              fontSize: hsz(16),
              fontWeight: 700,
              color: c.labelColor,
              marginBottom: 2,
            },
            c.label
          ),
          h(
            "div",
            {
              display: "flex",
              flexDirection: "row",
              alignItems: "baseline",
              gap: 5,
            },
            [
              h(
                "div",
                {
                  display: "flex",
                  fontFamily: typo.boldFont,
                  fontSize: hsz(28),
                  fontWeight: 700,
                  color: c.valColor,
                },
                c.value
              ),
              c.sub
                ? h(
                    "div",
                    {
                      display: "flex",
                      fontFamily: typo.boldFont,
                      fontSize: hsz(16),
                      fontWeight: 700,
                      color: c.valColor,
                    },
                    c.sub
                  )
                : "",
            ]
          ),
        ]
      )
    )
  );

  // Weekly team breakdown bar
  const weeklyTeamBar =
    isWeekly && draft.teamSummaries.length > 0
      ? h(
          "div",
          {
            display: "flex",
            flexDirection: "row",
            flexWrap: "wrap",
            alignItems: "center",
            gap: 12,
            width: "100%",
            padding: "9px 14px",
            backgroundColor: typo.cardBg,
            borderLeft: `1px solid ${typo.borderColor}`,
            borderRight: `1px solid ${typo.borderColor}`,
            borderBottom: `1px solid ${typo.borderColor}`,
            marginBottom: 20,
          },
          [
            h(
              "div",
              {
                display: "flex",
                fontFamily: typo.boldFont,
                fontSize: hsz(16),
                fontWeight: 700,
                color: typo.themeAccent,
              },
              "파트별 분포"
            ),
            ...draft.teamSummaries.map((ts) =>
              h(
                "div",
                {
                  display: "flex",
                  flexDirection: "row",
                  alignItems: "baseline",
                  gap: 4,
                },
                [
                  h(
                    "div",
                    {
                      display: "flex",
                      fontFamily: typo.boldFont,
                      fontSize: hsz(16),
                      fontWeight: 700,
                      color: getTeamColor(undefined, ts.team),
                    },
                    cleanReportText(ts.team)
                  ),
                  h(
                    "div",
                    {
                      display: "flex",
                      fontFamily: typo.bodyFont,
                      fontSize: bsz(20),
                      color: typo.inkMuted,
                    },
                    `완료 ${ts.completedCount} · 예정 ${ts.inProgressCount}`
                  ),
                ]
              )
            ),
          ]
        )
      : null;

  // Dynamic section numbering
  let nextSectionNum = 3;
  const showUpcomingSection = isWeekly || draft.upcomingTasks.length > 0;
  const upcomingSectionNum = showUpcomingSection ? nextSectionNum++ : 0;
  const showFollowUpSection = draft.followUps.length > 0;
  const followUpSectionNum = showFollowUpSection ? nextSectionNum++ : 0;

  // Follow-up section
  const followUpSection = showFollowUpSection
    ? h(
        "div",
        {
          display: "flex",
          flexDirection: "column",
          width: "100%",
          marginBottom: 20,
        },
        [
          renderSectionHeading(`${followUpSectionNum}. ${sectionLabels.followUp}`),
          h(
            "div",
            {
              display: "flex",
              flexDirection: "row",
              width: "100%",
              backgroundColor: typo.subHeaderBg,
              border: `1px solid ${typo.subHeaderBg}`,
            },
            [
              { label: "중요도", w: "11%" },
              { label: "담당", w: "16%" },
              { label: sectionLabels.followUpColItem, w: "27%" },
              { label: sectionLabels.followUpColAction, w: "46%" },
            ].map((col, idx) =>
              h(
                "div",
                {
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  width: col.w,
                  padding: "9px 6px",
                  fontFamily: typo.boldFont,
                  fontSize: hsz(17),
                  fontWeight: 700,
                  color: typo.tableHeaderText,
                  borderRight:
                    idx < 3 ? "1px solid rgba(255,255,255,0.18)" : "none",
                },
                col.label
              )
            )
          ),
          ...draft.followUps.map((fu, idx) => {
            const pColor =
              fu.priority === "높음"
                ? "#991B1B"
                : fu.priority === "보통"
                  ? "#92400E"
                  : "#475569";
            const pBg =
              fu.priority === "높음"
                ? "rgba(185, 28, 28, 0.11)"
                : fu.priority === "보통"
                  ? "rgba(180, 83, 9, 0.11)"
                  : "rgba(100, 116, 139, 0.11)";
            const owner = parseOwner(fu.owner, undefined, ownerToTeamMap);
            const isHigh = fu.priority === "높음";
            return h(
              "div",
              {
                display: "flex",
                flexDirection: "row",
                alignItems: "stretch",
                width: "100%",
                backgroundColor: idx % 2 === 1 ? typo.zebraBg : "transparent",
                borderLeft: `1px solid ${typo.borderColor}`,
                borderRight: `1px solid ${typo.borderColor}`,
                borderBottom: `1px solid ${typo.borderColor}`,
              },
              [
                h(
                  "div",
                  {
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    width: "11%",
                    padding: "10px 6px",
                    borderRight: `1px solid ${typo.borderColor}`,
                  },
                  h(
                    "div",
                    {
                      display: "flex",
                      padding: "2px 8px",
                      borderRadius: 4,
                      fontFamily: typo.boldFont,
                      fontSize: hsz(14),
                      fontWeight: 700,
                      color: pColor,
                      backgroundColor: pBg,
                      border: `1px solid ${pColor}55`,
                    },
                    fu.priority
                  )
                ),
                h(
                  "div",
                  {
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    width: "16%",
                    padding: "10px 8px",
                    borderRight: `1px solid ${typo.borderColor}`,
                  },
                  renderOwnerCell(owner.team, owner.person)
                ),
                h(
                  "div",
                  {
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "center",
                    width: "27%",
                    padding: "10px 12px",
                    borderRight: `1px solid ${typo.borderColor}`,
                  },
                  isHigh
                    ? h(
                        "div",
                        {
                          display: "flex",
                          fontFamily: typo.boldFont,
                          fontSize: hsz(18),
                          fontWeight: 700,
                          color: typo.inkPrimary,
                          lineHeight: 1.45,
                        },
                        stripEmphasisMarkers(formatSentence(fu.item))
                      )
                    : renderMultilineBlocks(
                        formatSentence(fu.item),
                        bsz(22),
                        typo.inkPrimary,
                        typo
                      )
                ),
                h(
                  "div",
                  {
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "center",
                    width: "46%",
                    padding: "10px 12px",
                  },
                  renderMultilineBlocks(
                    formatSentence(fu.action),
                    bsz(21),
                    typo.inkSecondary,
                    typo
                  )
                ),
              ]
            );
          }),
        ]
      )
    : null;

  // Assemble full paper document tree
  const sheetChildren: VNode[] = [
    // Background cotton paper photo + warm archival glaze
    ...(isPaper && paperTextureUri
      ? [
          h(
            "img",
            {
              position: "absolute",
              top: 0,
              left: 0,
              width: "100%",
              height: "100%",
              objectFit: "cover",
            },
            undefined,
            { src: paperTextureUri }
          ),
          h("div", {
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundImage:
              "linear-gradient(180deg, rgba(252, 249, 242, 0.50) 0%, rgba(248, 243, 232, 0.40) 52%, rgba(242, 235, 220, 0.56) 100%)",
          }),
        ]
      : []),

    // Foreground report content
    h(
      "div",
      {
        display: "flex",
        flexDirection: "column",
        position: "relative",
        width: "100%",
        padding: "26px 26px 24px 26px",
      },
      [
        // Top Institutional Double Ink Rule
        h("div", {
          display: "flex",
          width: "100%",
          height: 6,
          borderTop: `2.5px solid ${typo.themeAccent}`,
          borderBottom: `1px solid ${typo.themeSubAccent}`,
          marginBottom: 18,
        }),

        // Header + Approval Box
        h(
          "div",
          {
            display: "flex",
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            width: "100%",
            marginBottom: 16,
            gap: 16,
          },
          [
            h(
              "div",
              {
                display: "flex",
                flexDirection: "column",
                flex: 1,
                minWidth: 0,
              },
              [
                h(
                  "div",
                  {
                    display: "flex",
                    fontFamily: typo.boldFont,
                    fontSize: hsz(16),
                    fontWeight: 700,
                    color: typo.themeSubAccent,
                    marginBottom: 4,
                  },
                  `HD HYUNDAI SAMHO · ${draft.departmentName}  |  ${
                    isWeekly ? "WEEKLY REPORT" : "DAILY BRIEF"
                  }`
                ),
                h(
                  "div",
                  {
                    display: "flex",
                    fontFamily: typo.boldFont,
                    fontSize: hsz(33),
                    fontWeight: 700,
                    color: typo.themeAccent,
                    lineHeight: 1.2,
                    marginBottom: 8,
                  },
                  formattedTitle
                ),
                h(
                  "div",
                  {
                    display: "flex",
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 8,
                  },
                  [
                    h(
                      "div",
                      {
                        display: "flex",
                        padding: "2px 8px",
                        borderRadius: 4,
                        backgroundColor: "rgba(22, 50, 79, 0.09)",
                        border: `1px solid ${typo.themeAccent}44`,
                        fontFamily: typo.boldFont,
                        fontSize: hsz(15),
                        fontWeight: 700,
                        color: typo.themeAccent,
                      },
                      reportBadge
                    ),
                    h(
                      "div",
                      {
                        display: "flex",
                        fontFamily: typo.bodyFont,
                        fontSize: bsz(22),
                        color: typo.inkPrimary,
                      },
                      `${periodMetaLabel}: ${formattedPeriod}`
                    ),
                  ]
                ),
              ]
            ),
            approvalBox,
          ]
        ),

        // Document Metadata Table
        h(
          "div",
          {
            display: "flex",
            flexDirection: "column",
            width: "100%",
            marginBottom: 16,
          },
          [
            metaRow(
              "문서번호",
              cleanReportText(draft.docNumber),
              "작성일시",
              formattedGeneratedAt,
              true
            ),
            metaRow(
              "보고범위",
              cleanReportText(draft.scopeLabel),
              authorShort ? "작성자" : "보고부서",
              authorShort
                ? `${cleanReportText(draft.departmentName)} ${authorShort}`
                : cleanReportText(draft.departmentName),
              false
            ),
          ]
        ),

        // KPI Strip
        kpiStrip,

        // Weekly Team Breakdown
        ...(weeklyTeamBar ? [weeklyTeamBar] : []),

        // Section 1: Executive Summary
        h(
          "div",
          {
            display: "flex",
            flexDirection: "column",
            width: "100%",
            marginBottom: 20,
          },
          [
            renderSectionHeading(sectionLabels.summary),
            h(
              "div",
              {
                display: "flex",
                flexDirection: "column",
                width: "100%",
                backgroundColor: typo.cardBg,
                border: `1px solid ${typo.borderColor}`,
                borderRadius: 3,
                padding: "13px 16px",
              },
              [
                renderMultilineBlocks(
                  formattedExecutiveSummary,
                  bsz(24),
                  typo.inkPrimary,
                  typo
                ),
                ...(formattedHighlights.length > 0
                  ? [
                      h(
                        "div",
                        {
                          display: "flex",
                          flexDirection: "column",
                          width: "100%",
                          marginTop: 10,
                          paddingTop: 10,
                          borderTop: `1px dashed ${typo.borderColor}`,
                          gap: 5,
                        },
                        formattedHighlights.map((hl) =>
                          h(
                            "div",
                            {
                              display: "flex",
                              flexDirection: "row",
                              alignItems: "flex-start",
                              width: "100%",
                            },
                            [
                              h(
                                "div",
                                {
                                  display: "flex",
                                  width: 16,
                                  flexShrink: 0,
                                  fontFamily: typo.boldFont,
                                  fontSize: hsz(16),
                                  fontWeight: 700,
                                  color: typo.themeAccent,
                                  lineHeight: 1.5,
                                },
                                "▪"
                              ),
                              h(
                                "div",
                                { display: "flex", flex: 1, minWidth: 0 },
                                renderRichTextLine(
                                  hl,
                                  bsz(23),
                                  typo.inkPrimary,
                                  typo,
                                  true
                                )
                              ),
                            ]
                          )
                        )
                      ),
                    ]
                  : []),
              ]
            ),
          ]
        ),

        // Section 2: Period Tasks Table
        h(
          "div",
          {
            display: "flex",
            flexDirection: "column",
            width: "100%",
            marginBottom: 20,
          },
          [
            renderSectionHeading(sectionLabels.tasks),
            renderTaskTable(
              allPeriodTasks,
              sectionLabels.tasksEmpty,
              true,
              typo.tableHeaderBg,
              sectionLabels.tasksColDetail,
              sectionLabels.tasksColTime
            ),
          ]
        ),

        // Section 3: Upcoming Schedule Table
        ...(showUpcomingSection
          ? [
              h(
                "div",
                {
                  display: "flex",
                  flexDirection: "column",
                  width: "100%",
                  marginBottom: 20,
                },
                [
                  renderSectionHeading(
                    `${upcomingSectionNum}. ${sectionLabels.upcoming}`
                  ),
                  renderTaskTable(
                    draft.upcomingTasks,
                    sectionLabels.upcomingEmpty,
                    false,
                    typo.upcomingHeaderBg,
                    sectionLabels.upcomingColDetail,
                    sectionLabels.upcomingColTime
                  ),
                ]
              ),
            ]
          : []),

        // Section 4: Follow-ups
        ...(followUpSection ? [followUpSection] : []),

        // Closing Note
        ...(formattedClosingNote
          ? [
              h(
                "div",
                {
                  display: "flex",
                  flexDirection: "row",
                  alignItems: "flex-start",
                  gap: 8,
                  width: "100%",
                  padding: "12px 16px",
                  backgroundColor: typo.cardBg,
                  border: `1px solid ${typo.borderColor}`,
                  borderRadius: 3,
                  marginBottom: 14,
                },
                [
                  h(
                    "div",
                    {
                      display: "flex",
                      flexShrink: 0,
                      fontFamily: typo.boldFont,
                      fontSize: hsz(17),
                      fontWeight: 700,
                      color: typo.themeAccent,
                      lineHeight: 1.5,
                    },
                    sectionLabels.closing
                  ),
                  h(
                    "div",
                    { display: "flex", flex: 1, minWidth: 0 },
                    renderMultilineBlocks(
                      formattedClosingNote,
                      bsz(22),
                      typo.inkSecondary,
                      typo
                    )
                  ),
                ]
              ),
            ]
          : []),

        // Official Footer
        h(
          "div",
          {
            display: "flex",
            flexDirection: "row",
            justifyContent: "space-between",
            alignItems: "center",
            width: "100%",
            marginTop: 8,
            paddingTop: 10,
            borderTop: `1px solid ${typo.borderColor}`,
          },
          [
            h(
              "div",
              {
                display: "flex",
                fontFamily: typo.bodyFont,
                fontSize: bsz(19),
                color: typo.inkMuted,
              },
              "HD현대삼호 동반성장부 통합 업무 워크스페이스 작성본"
            ),
            h(
              "div",
              {
                display: "flex",
                fontFamily: typo.bodyFont,
                fontSize: bsz(19),
                color: typo.inkMuted,
              },
              cleanReportText(draft.docNumber)
            ),
          ]
        ),
      ]
    ),
  ];

  // Desk outer frame + stacked paper sheet visual (compact 884px width prevents email downscaling)
  const rootTree = h(
    "div",
    {
      display: "flex",
      flexDirection: "column",
      alignItems: "center",
      width: 884,
      padding: "12px 12px 16px 12px",
      backgroundColor: isPaper ? "#E6DFD1" : "#EEF1F5",
    },
    h(
      "div",
      {
        display: "flex",
        flexDirection: "column",
        position: "relative",
        width: 860,
        backgroundColor: isPaper ? "#FAF6EC" : "#FFFFFF",
        border: `1px solid ${isPaper ? "#D5CBB8" : "#CBD5E1"}`,
        borderRadius: isPaper ? 2 : 8,
        overflow: "hidden",
        boxShadow: isPaper
          ? "0 10px 24px rgba(45, 36, 24, 0.20)"
          : "0 4px 16px rgba(15, 23, 42, 0.08)",
      },
      sheetChildren
    )
  );

  const satoriFn = resolveDefaultFn<typeof satori>(satori, "satori");
  const svg = await satoriFn(rootTree as any, {
    width: 884,
    fonts: satoriFonts,
  });

  const resvg = new Resvg(svg, {
    fitTo: {
      mode: "width",
      value: 1640,
    },
  });
  const pngBuffer = Buffer.from(resvg.render().asPng());
  try {
    const sharpFn = resolveDefaultFn<typeof sharp>(sharp, "sharp");
    const jpegBuffer = await sharpFn(pngBuffer)
      .jpeg({ quality: 88, mozjpeg: true })
      .toBuffer();
    return { buffer: jpegBuffer, mimeType: "image/jpeg" };
  } catch {
    return { buffer: pngBuffer, mimeType: "image/png" };
  }
}
