export type ReportTaskStatus = 'todo' | 'completed';
export type ReportType = 'daily' | 'weekly';
export type ReportPaperStyle = 'paper' | 'lined' | 'plain';
export type ReportFontStyle = 'handwriting' | 'neatHand' | 'formal';

export interface ReportTaskItem {
  id: string;
  teamId: string;
  teamName: string;
  title: string;
  assignee: string;
  startDate: string;
  endDate: string;
  startTime: string;
  endTime: string;
  location: string;
  description: string;
  aiSummary?: string;
  isFocus: boolean;
  status: ReportTaskStatus;
  typeLabel: string;
}

export interface ReportFollowUpItem {
  item: string;
  owner: string;
  action: string;
  priority: '높음' | '보통' | '참고';
}

export interface ReportTeamSummary {
  team: string;
  summary: string;
  completedCount: number;
  inProgressCount: number;
}

export interface AIReportDraft {
  reportType: ReportType;
  docNumber: string;
  reportTitle: string;
  periodLabel: string;
  referenceDate: string;
  departmentName: string;
  authorName: string;
  scopeLabel: string;
  generatedAt: string;
  metrics: {
    total: number;
    completed: number;
    inProgress: number;
    todo: number;
    focus: number;
    completionRate: number;
  };
  executiveSummary: string;
  keyHighlights: string[];
  completedOverview: string;
  inProgressOverview: string;
  completedTasks: ReportTaskItem[];
  inProgressTasks: ReportTaskItem[];
  upcomingTasks: ReportTaskItem[];
  teamSummaries: ReportTeamSummary[];
  followUps: ReportFollowUpItem[];
  closingNote: string;
}

export const TEAM_NAME_MAP: Record<string, string> = {
  t_notice: '부서공지',
  t5: '담당임원',
  t6: '부서장',
  t1: '기획과',
  t2: '지원과',
  t3: '인력지원과',
  t4: '협력과',
};

export const TEAM_COLOR_MAP: Record<string, string> = {
  t_notice: '#64748B',
  t5: '#DC2626',
  t6: '#4F46E5',
  t1: '#0284C7',
  t2: '#16A34A',
  t3: '#D97706',
  t4: '#9333EA',
};

export function getTeamNameById(teamId?: string): string {
  if (!teamId) return '기타';
  return TEAM_NAME_MAP[teamId] || '기타';
}

export function getTaskTypeLabel(type?: string): string {
  switch (type) {
    case 'notice':
      return '부서공지';
    case 'section':
      return '과단위';
    case 'department':
      return '부서단위';
    default:
      return '개인별';
  }
}

export function resolveTaskStatus(
  task: {
    status?: string;
    startDate: string;
    endDate: string;
    startTime?: string;
    endTime?: string;
  },
  currentDateStr: string,
  currentTimeHHMM?: string
): ReportTaskStatus {
  const endDate = String(task.endDate || task.startDate || '').trim();
  if (!endDate) return 'todo';

  // 날짜가 지났으면 진행완료
  if (endDate < currentDateStr) {
    return 'completed';
  }
  // 날짜가 아직 안 지났으면 진행예정
  if (endDate > currentDateStr) {
    return 'todo';
  }
  // 당일 종료 일정: 종료 시간이 지났으면 진행완료, 아직 안 지났으면 진행예정
  if (task.endTime && currentTimeHHMM && task.endTime <= currentTimeHHMM) {
    return 'completed';
  }
  return 'todo';
}

export function escapeHtml(str: string | undefined | null): string {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const CLEAN_INVISIBLE_RE = /[\u200B-\u200D\uFEFF]/g;
const CLEAN_NEWLINE_RE = /\r\n?|\u2028|\u2029/g;
const CLEAN_LITERAL_NL_RE = /\\r\\n|\\n|\\r/g;
const CLEAN_EDGE_BR_START_RE = /^(?:\s*<br\s*\/?>\s*)+/i;
const CLEAN_EDGE_BR_END_RE = /(?:\s*<br\s*\/?>\s*)+$/i;
const CLEAN_LINE_TRIM_RE = /^[\t \u00A0\u3000\v\f]+|[\t \u00A0\u3000\v\f]+$/g;

export function cleanReportText(str: string | undefined | null): string {
  if (!str) return '';
  const normalized = String(str)
    .replace(CLEAN_INVISIBLE_RE, '')
    .replace(CLEAN_NEWLINE_RE, '\n')
    .replace(CLEAN_LITERAL_NL_RE, '\n')
    .replace(CLEAN_EDGE_BR_START_RE, '')
    .replace(CLEAN_EDGE_BR_END_RE, '');

  const rawLines = normalized.split('\n');
  let start = 0;
  let end = rawLines.length - 1;
  const trimmedLines = rawLines.map((line) => line.replace(CLEAN_LINE_TRIM_RE, ''));

  while (start <= end && trimmedLines[start] === '') start++;
  while (end >= start && trimmedLines[end] === '') end--;
  if (start > end) return '';

  const collapsed: string[] = [];
  let prevEmpty = false;
  for (let i = start; i <= end; i++) {
    const line = trimmedLines[i];
    if (line === '') {
      if (!prevEmpty) {
        collapsed.push('');
        prevEmpty = true;
      }
    } else {
      collapsed.push(line);
      prevEmpty = false;
    }
  }

  return collapsed.join('\n');
}

const PURE_DATE_RE =
  /(?<![\d\-/.])(?:((?:19|20)\d{2})\s*[-.]\s*(0?[1-9]|1[0-2])\s*[-.]\s*(0?[1-9]|[12]\d|3[01])(?![\d\-/.])|(0?[1-9]|1[0-2])-(0?[1-9]|[12]\d|3[01])(?![\d\-/.:]))/g;

/**
 * Formats pure date/period/location strings (e.g., periodLabel, generatedAt, location)
 * using slashes (YYYY/MM/DD or MM/DD) WITHOUT wrapping them in parentheses.
 */
export function formatPureDateString(str: string | undefined | null): string {
  const cleaned = cleanReportText(str);
  if (!cleaned) return '';
  return cleaned.replace(
    PURE_DATE_RE,
    (_match, y, ym, yd, mdMonth, mdDay) =>
      y ? `${y}/${ym}/${yd}` : `${mdMonth}/${mdDay}`
  );
}

const MAX_DAYS_BY_MONTH = [0, 31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const FAST_DATE_CHECK_RE = /\d\s*[-/.]\s*\d/;
const TILDE_SPLIT_RE = /\s*[~～]\s*/;
const DATE_PART_RE =
  /^(?:((?:19|20)\d{2}|'\d{2})\s*[-/.]\s*(0?[1-9]|1[0-2])\s*[-/.]\s*(0?[1-9]|[12]\d|3[01])|(0?[1-9]|1[0-2])[-/](0?[1-9]|[12]\d|3[01]))(?:\s*[(\uFF08]([월화수목금토일])[)\uFF09])?$/;
const DAY_ONLY_RE = /^(0?[1-9]|[12]\d|3[01])(?:\s*[(\uFF08]([월화수목금토일])[)\uFF09])?$/;
const NON_DATE_UNIT_SUFFIX_RE = /^(?:분기|건|명|개|회|%|배|층|호)/;

const SINGLE_DATE_PATTERN =
  `(?:(?:(?:19|20)\\d{2}|'\\d{2})(?:[-/.](?:0?[1-9]|1[0-2])[-/.](?:0?[1-9]|[12]\\d|3[01])|\\.\\s+(?:0?[1-9]|1[0-2])\\.\\s+(?:0?[1-9]|[12]\\d|3[01]))|(?:0?[1-9]|1[0-2])[-/](?:0?[1-9]|[12]\\d|3[01]))(?:\\s*[(\\uFF08][월화수목금토일][)\\uFF09])?`;

const RANGE_END_PATTERN =
  `(?:${SINGLE_DATE_PATTERN}|(?:0?[1-9]|[12]\\d|3[01])(?!(?:[\\d:/.-]|분기|건|명|개|회|%|배|층|호|시|분))(?:\\s*[(\\uFF08][월화수목금토일][)\\uFF09])?)`;

const INLINE_DATE_RE = new RegExp(
  `(?<![A-Za-z0-9\\-/.])(${SINGLE_DATE_PATTERN}(?:\\s*[~～]\\s*${RANGE_END_PATTERN})?)(?![\\d\\-/.:])`,
  'g'
);

function isValidMonthDay(month: number, day: number): boolean {
  return month >= 1 && month <= 12 && day >= 1 && day <= MAX_DAYS_BY_MONTH[month];
}

function validateAndNormalizeDatePart(part: string): { valid: boolean; normalized: string; hasYear: boolean } {
  const m = DATE_PART_RE.exec(part);
  if (!m) return { valid: false, normalized: part, hasYear: false };

  const weekday = m[6] ? `(${m[6]})` : '';
  if (m[1]) {
    const month = Number(m[2]);
    const day = Number(m[3]);
    if (!isValidMonthDay(month, day)) return { valid: false, normalized: part, hasYear: true };
    return { valid: true, normalized: `${m[1]}/${m[2]}/${m[3]}${weekday}`, hasYear: true };
  }

  const month = Number(m[4]);
  const day = Number(m[5]);
  if (!isValidMonthDay(month, day)) return { valid: false, normalized: part, hasYear: false };
  return { valid: true, normalized: `${m[4]}/${m[5]}${weekday}`, hasYear: false };
}

function normalizeDateToken(raw: string): { valid: boolean; normalized: string; hasYear: boolean } {
  const tildeSplit = raw.split(TILDE_SPLIT_RE);
  if (tildeSplit.length === 1) {
    return validateAndNormalizeDatePart(tildeSplit[0]);
  }
  if (tildeSplit.length === 2) {
    const startRes = validateAndNormalizeDatePart(tildeSplit[0]);
    if (!startRes.valid) return { valid: false, normalized: raw, hasYear: false };

    const endFullOrMd = validateAndNormalizeDatePart(tildeSplit[1]);
    if (endFullOrMd.valid) {
      return {
        valid: true,
        normalized: `${startRes.normalized}~${endFullOrMd.normalized}`,
        hasYear: startRes.hasYear || endFullOrMd.hasYear,
      };
    }

    const endDayMatch = DAY_ONLY_RE.exec(tildeSplit[1]);
    if (endDayMatch) {
      const endDay = Number(endDayMatch[1]);
      if (endDay >= 1 && endDay <= 31) {
        const weekday = endDayMatch[2] ? `(${endDayMatch[2]})` : '';
        return {
          valid: true,
          normalized: `${startRes.normalized}~${endDayMatch[1]}${weekday}`,
          hasYear: startRes.hasYear,
        };
      }
    }
  }
  return { valid: false, normalized: raw, hasYear: false };
}

function isOpenParen(ch: string): boolean {
  return ch === '(' || ch === '（';
}

function isCloseParen(ch: string): boolean {
  return ch === ')' || ch === '）';
}

function normalizeSentenceDatesLine(line: string): string {
  if (!line || !FAST_DATE_CHECK_RE.test(line)) return line;

  // 1. Collect valid date matches first so lines without valid dates skip paren-stack work
  const matches: Array<{ start: number; end: number; normalized: string }> = [];
  INLINE_DATE_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = INLINE_DATE_RE.exec(line)) !== null) {
    const raw = m[1];
    const start = m.index;
    const end = start + raw.length;

    // Guard against time fragments like 12:05-13
    if (start >= 2 && line[start - 1] === ':' && line[start - 2] >= '0' && line[start - 2] <= '9') {
      continue;
    }

    const parsed = normalizeDateToken(raw);
    if (!parsed.valid) continue;

    // Guard against fractions/ratios like 1/4분기, 3/5건, 2/10명 when no year is present
    if (!parsed.hasYear && NON_DATE_UNIT_SUFFIX_RE.test(line.slice(end))) {
      continue;
    }

    matches.push({ start, end, normalized: parsed.normalized });
  }

  if (matches.length === 0) return line;

  // 2. Pair all balanced parentheses (ASCII & full-width) on this line; record stray typo parens
  const openStack: number[] = [];
  const matchedPairs: Array<{ open: number; close: number }> = [];
  const unmatchedOpens = new Set<number>();
  const unmatchedCloses = new Set<number>();

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (isOpenParen(ch)) {
      openStack.push(i);
    } else if (isCloseParen(ch)) {
      if (openStack.length > 0) {
        matchedPairs.push({ open: openStack.pop()!, close: i });
      } else {
        unmatchedCloses.add(i);
      }
    }
  }
  for (const idx of openStack) {
    unmatchedOpens.add(idx);
  }

  // 3. Apply replacements left to right, preserving existing parens & repairing missing/stray parens
  let result = '';
  let cursor = 0;

  for (const dm of matches) {
    if (dm.start < cursor) continue;

    // Pairs strictly enclosing the entire date token (internal weekday '(목)' has open >= dm.start so excluded)
    const enclosing = matchedPairs
      .filter((p) => p.open < dm.start && dm.end <= p.close)
      .sort((a, b) => a.close - a.open - (b.close - b.open));

    if (enclosing.length > 0) {
      const innermost = enclosing[0];
      const innerTight =
        line.slice(innermost.open + 1, dm.start).trim() === '' &&
        line.slice(dm.end, innermost.close).trim() === '';

      if (innerTight && innermost.open >= cursor) {
        // Collapse redundant nested tight parens like ((11-19)) and normalize full-width/padded ( 11-19 )
        let outermostTight = innermost;
        for (let k = 1; k < enclosing.length; k++) {
          const candidate = enclosing[k];
          const wrapsPrev =
            line.slice(candidate.open + 1, outermostTight.open).trim() === '' &&
            line.slice(outermostTight.close + 1, candidate.close).trim() === '';
          if (wrapsPrev && candidate.open >= cursor) {
            outermostTight = candidate;
          } else {
            break;
          }
        }
        result += line.slice(cursor, outermostTight.open);
        result += `(${dm.normalized})`;
        cursor = outermostTight.close + 1;
      } else {
        // Already inside broader balanced parentheses (e.g. "(11-19, 본관)") -> normalize date only, no extra parens
        result += line.slice(cursor, dm.start);
        result += dm.normalized;
        cursor = dm.end;
      }
    } else {
      // Not inside balanced parens -> absorb adjacent unmatched typo '(' or ')' and wrap cleanly once
      let replaceStart = dm.start;
      let scanLeft = dm.start;
      while (scanLeft > cursor) {
        let wsLeft = scanLeft;
        while (wsLeft > cursor && (line[wsLeft - 1] === ' ' || line[wsLeft - 1] === '\t')) {
          wsLeft--;
        }
        if (wsLeft > cursor && unmatchedOpens.has(wsLeft - 1)) {
          replaceStart = wsLeft - 1;
          scanLeft = replaceStart;
        } else {
          break;
        }
      }

      let replaceEnd = dm.end;
      let scanRight = dm.end;
      while (scanRight < line.length) {
        let wsRight = scanRight;
        while (wsRight < line.length && (line[wsRight] === ' ' || line[wsRight] === '\t')) {
          wsRight++;
        }
        if (wsRight < line.length && unmatchedCloses.has(wsRight)) {
          replaceEnd = wsRight + 1;
          scanRight = replaceEnd;
        } else {
          break;
        }
      }

      result += line.slice(cursor, replaceStart);
      result += `(${dm.normalized})`;
      cursor = replaceEnd;
    }
  }

  result += line.slice(cursor);
  return result;
}

/**
 * Normalizes numeric dates inside sentence text to slash format wrapped in single parentheses,
 * repairs missing '(' or ')' typos around dates, and avoids duplicating existing parentheses.
 */
export function normalizeSentenceDates(str: string | undefined | null): string {
  const cleaned = cleanReportText(str);
  if (!cleaned) return '';
  return cleaned
    .split('\n')
    .map((line) => normalizeSentenceDatesLine(line))
    .join('\n');
}

const POLITE_ENDING_RULES: Array<[RegExp, string]> = [
  [/드리겠습니다(?=$|[.\s,;)!?*])/g, '할 예정임'],
  [/하겠습니다(?=$|[.\s,;)!?*])/g, '할 예정임'],
  [/요청드립니다(?=$|[.\s,;)!?*])/g, '요청함'],
  [/부탁드립니다(?=$|[.\s,;)!?*])/g, '요청함'],
  [/바랍니다(?=$|[.\s,;)!?*])/g, '요망'],
  [/예정입니다(?=$|[.\s,;)!?*])/g, '예정임'],
  [/계획입니다(?=$|[.\s,;)!?*])/g, '계획임'],
  [/필요합니다(?=$|[.\s,;)!?*])/g, '필요함'],
  [/가능합니다(?=$|[.\s,;)!?*])/g, '가능함'],
  [/중요합니다(?=$|[.\s,;)!?*])/g, '중요함'],
  [/아닙니다(?=$|[.\s,;)!?*])/g, '아님'],
  [/어렵습니다(?=$|[.\s,;)!?*])/g, '어려움'],
  [/쉽습니다(?=$|[.\s,;)!?*])/g, '쉬움'],
  [/아쉽습니다(?=$|[.\s,;)!?*])/g, '아쉬움'],
  [/다릅니다(?=$|[.\s,;)!?*])/g, '다름'],
  [/빠릅니다(?=$|[.\s,;)!?*])/g, '빠름'],
  [/보입니다(?=$|[.\s,;)!?*])/g, '보임'],
  [/쓰입니다(?=$|[.\s,;)!?*])/g, '쓰임'],
  [/놓입니다(?=$|[.\s,;)!?*])/g, '놓임'],
  [/하였습니다(?=$|[.\s,;)!?*])/g, '함'],
  [/했습니다(?=$|[.\s,;)!?*])/g, '함'],
  [/되었습니다(?=$|[.\s,;)!?*])/g, '됨'],
  [/됐습니다(?=$|[.\s,;)!?*])/g, '됨'],
  [/있습니다(?=$|[.\s,;)!?*])/g, '있음'],
  [/없습니다(?=$|[.\s,;)!?*])/g, '없음'],
  [/합니다(?=$|[.\s,;)!?*])/g, '함'],
  [/됩니다(?=$|[.\s,;)!?*])/g, '됨'],
  [/집니다(?=$|[.\s,;)!?*])/g, '짐'],
  [/납니다(?=$|[.\s,;)!?*])/g, '남'],
  [/옵니다(?=$|[.\s,;)!?*])/g, '옴'],
  [/갑니다(?=$|[.\s,;)!?*])/g, '감'],
  [/봅니다(?=$|[.\s,;)!?*])/g, '봄'],
  [/줍니다(?=$|[.\s,;)!?*])/g, '줌'],
  [/입니다(?=$|[.\s,;)!?*])/g, '임'],
  [/습니다(?=$|[.\s,;)!?*])/g, '음'],
];

/**
 * Ensures executive report text uses concise Korean 음/슴/함체 rather than polite ~습니다/~입니다 endings.
 */
export function enforceReportConciseStyle(str: string | undefined | null): string {
  const cleaned = cleanReportText(str);
  if (!cleaned) return '';
  let result = cleaned;
  for (const [pattern, replacement] of POLITE_ENDING_RULES) {
    result = result.replace(pattern, replacement);
  }
  return result;
}

function formatSentenceText(str: string | undefined | null): string {
  return enforceReportConciseStyle(normalizeSentenceDates(cleanReportText(str)));
}

const HYPHEN_LINE_RE = /^[-–—]\s*(.*)$/;
const SUB_BULLET_LINE_RE =
  /^(?:([·•▪▫‣◦○◎□■◇◆△▲▽▼▷▶▸※+→⇒└↳✓✔])|(\*)(?=\s)|(>)(?=\s)|(\d+[.)])|(\(\d+\))|([①-⑮])|([가-하]\.))\s*(.*)$/;
const EXPLICIT_BOLD_TEST_RE = /\*\*[^*\n]+?\*\*/;
const EXPLICIT_BOLD_SPLIT_RE = /(\*\*[^*\n]+?\*\*)/g;

export function parseListLine(line: string): {
  kind: 'hyphen' | 'sub' | 'plain';
  marker: string;
  body: string;
} {
  const trimmed = line.trim();
  const hyphenMatch = HYPHEN_LINE_RE.exec(trimmed);
  if (hyphenMatch) {
    return { kind: 'hyphen', marker: '-', body: hyphenMatch[1].trim() };
  }
  const subMatch = SUB_BULLET_LINE_RE.exec(trimmed);
  if (subMatch) {
    const marker =
      subMatch[1] ||
      subMatch[2] ||
      subMatch[3] ||
      subMatch[4] ||
      subMatch[5] ||
      subMatch[6] ||
      subMatch[7] ||
      '·';
    const body = (subMatch[8] || '').trim();
    return { kind: 'sub', marker, body };
  }
  return { kind: 'plain', marker: '', body: trimmed };
}

/**
 * Ensures task detail lines in "주요 실적 및 추진 내용 / 주요 추진 내용 / 익일·차주 추진 내용"
 * start with "- ":
 * - Empty or literal "-" stays unchanged.
 * - Lines already starting with a hyphen (-, –, —) normalize to "- <body>".
 * - Lines starting with another sub-list symbol (·, •, ※, ○, □, ▷, →, └, +, * , 1., (1), ①, 가. etc.)
 *   are preserved as-is (note: **bold** is NOT treated as a bullet).
 * - Plain lines with no leading hyphen/symbol get "- " prepended on each line.
 */
export function ensureDetailHyphens(str: string | undefined | null): string {
  const cleaned = cleanReportText(str);
  if (!cleaned || cleaned === '-') return cleaned;

  const lines = cleaned
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');

  if (lines.length === 0) return '';

  return lines
    .map((line) => {
      const parsed = parseListLine(line);
      if (parsed.kind === 'hyphen') {
        return parsed.body ? `- ${parsed.body}` : '-';
      }
      if (parsed.kind === 'sub') {
        return parsed.body ? `${parsed.marker} ${parsed.body}` : parsed.marker;
      }
      return `- ${parsed.body}`;
    })
    .join('\n');
}

// Only bold unmistakable structural lead-ins at the very start of a line when no explicit **...** markers exist
const STRUCTURAL_LEADIN_RE =
  /^(\[(?:긴급|중요|필수|핵심|협조|지연|주의|결재|마감|보고)[^\]\n]{0,10}\]|(?:주요안건|핵심사항|핵심내용|협조요청|조치사항|대응방안|추진내용|추진목적|유의사항|특이사항|결론|비고|대상|목적):)(\s*.*)$/;

export function stripEmphasisMarkers(str: string | undefined | null): string {
  if (!str) return '';
  return String(str).replace(/\*\*([^*\n]+?)\*\*/g, '$1');
}

function getKeyPointBoldStyle(vis?: ReportVisualContext): string {
  const ink = vis?.inkPrimary ?? '#0f172a';
  // Nanum Pen Script ships only regular 400 weight, so add a light stroke ONLY on highlighted key points
  if (vis?.fontStyle === 'handwriting') {
    return `font-weight: 700; color: ${ink}; -webkit-text-stroke: 0.3px currentColor;`;
  }
  return `font-weight: 700; color: ${ink};`;
}

function renderRichInlineHtml(
  text: string | undefined | null,
  vis?: ReportVisualContext,
  allowStructuralLeadIn = true
): string {
  const raw = String(text ?? '');
  if (!raw) return '';
  const boldStyle = getKeyPointBoldStyle(vis);

  // 1) Honor explicit **key point** spans chosen semantically by AI or edited by the user
  if (EXPLICIT_BOLD_TEST_RE.test(raw)) {
    return raw
      .split(EXPLICIT_BOLD_SPLIT_RE)
      .map((part) => {
        if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
          return `<strong style="${boldStyle}">${escapeHtml(part.slice(2, -2))}</strong>`;
        }
        return escapeHtml(part);
      })
      .join('');
  }

  // 2) Otherwise only bold explicit structural lead-ins at line start (never randomly slice words mid-sentence)
  if (allowStructuralLeadIn) {
    const leadMatch = STRUCTURAL_LEADIN_RE.exec(raw);
    if (leadMatch) {
      return `<strong style="${boldStyle}">${escapeHtml(leadMatch[1])}</strong>${escapeHtml(leadMatch[2])}`;
    }
  }

  return escapeHtml(raw);
}

function renderMultilineHtml(
  str: string | undefined | null,
  vis?: ReportVisualContext
): string {
  const cleaned = cleanReportText(str);
  if (!cleaned) return '';
  const lines = cleaned.split('\n').filter((line) => line.trim() !== '');
  if (lines.length === 0) return '';
  if (lines.length === 1 && lines[0].trim() === '-') {
    return '-';
  }
  if (lines.length === 1 && parseListLine(lines[0]).kind === 'plain') {
    return renderRichInlineHtml(lines[0], vis);
  }
  let hasSeenHyphen = false;
  return lines
    .map((line, idx) => {
      const marginTop = idx === 0 ? '0' : '3px';
      const trimmed = line.trim();
      if (trimmed === '-') {
        return `<div style="margin: ${marginTop} 0 0 0; line-height: 1.55;">-</div>`;
      }
      const parsed = parseListLine(trimmed);
      if (parsed.kind === 'hyphen') {
        hasSeenHyphen = true;
        return `<div style="margin: ${marginTop} 0 0 0; padding-left: 12px; text-indent: -12px; line-height: 1.55;">- ${renderRichInlineHtml(parsed.body, vis)}</div>`;
      }
      if (parsed.kind === 'sub') {
        const markerPad = Math.max(12, parsed.marker.length * 7 + 5);
        const leftPad = hasSeenHyphen ? 12 + markerPad : markerPad;
        return `<div style="margin: ${marginTop} 0 0 0; padding-left: ${leftPad}px; text-indent: -${markerPad}px; line-height: 1.55;">${escapeHtml(parsed.marker)} ${renderRichInlineHtml(parsed.body, vis)}</div>`;
      }
      return `<div style="margin: ${marginTop} 0 0 0; line-height: 1.55;">${renderRichInlineHtml(parsed.body, vis)}</div>`;
    })
    .join('');
}

const TEAM_COLOR_BY_NAME: Record<string, string> = {
  부서공지: '#64748B',
  담당임원: '#DC2626',
  부서장: '#4F46E5',
  기획과: '#0284C7',
  지원과: '#16A34A',
  인력지원과: '#D97706',
  협력과: '#9333EA',
  동반성장부: '#0A2540',
};

const KNOWN_TEAM_NAMES = [
  '인력지원과',
  '동반성장부',
  '부서공지',
  '담당임원',
  '부서장',
  '기획과',
  '지원과',
  '협력과',
];

function getTeamColor(teamId?: string, teamName?: string): string {
  if (teamId && TEAM_COLOR_MAP[teamId]) return TEAM_COLOR_MAP[teamId];
  if (teamName) {
    const clean = teamName.trim();
    if (TEAM_COLOR_BY_NAME[clean]) return TEAM_COLOR_BY_NAME[clean];
    for (const key of KNOWN_TEAM_NAMES) {
      if (clean.includes(key)) return TEAM_COLOR_BY_NAME[key] || '#0A2540';
    }
  }
  return '#0A2540';
}

function parseOwnerDisplay(
  rawOwner: string | undefined | null,
  teamNameHint?: string,
  ownerToTeamMap?: Map<string, string>
): { team: string; person: string } {
  const cleanOwner = String(rawOwner || '').trim();
  const cleanTeamHint = String(teamNameHint || '').trim();

  // Case 1: Explicit teamName provided (task rows)
  if (cleanTeamHint) {
    let person = cleanOwner;
    if (person === '-' || person === cleanTeamHint) {
      person = '';
    } else if (person.startsWith(cleanTeamHint)) {
      person = person.slice(cleanTeamHint.length).replace(/^[\s/·:\-,(]+/, '').replace(/\)$/, '').trim();
    }
    return { team: cleanTeamHint, person };
  }

  if (!cleanOwner || cleanOwner === '-') {
    return { team: '', person: '-' };
  }

  // Case 2: Already separated by newline
  if (cleanOwner.includes('\n')) {
    const parts = cleanOwner
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length >= 2) {
      return { team: parts[0], person: parts.slice(1).join(' ') };
    }
  }

  // Case 3: Starts with a known department/section name + person name/rank
  for (const known of KNOWN_TEAM_NAMES) {
    if (cleanOwner === known) {
      return { team: known, person: '' };
    }
    if (cleanOwner.startsWith(known)) {
      const rest = cleanOwner
        .slice(known.length)
        .replace(/^[\s/·:\-,(]+/, '')
        .replace(/\)$/, '')
        .trim();
      if (rest) {
        return { team: known, person: rest };
      }
      return { team: known, person: '' };
    }
  }

  // Case 4: Generic Korean org unit suffix (e.g., *과, *팀, *부, *파트, *실) + person
  const orgMatch = cleanOwner.match(
    /^([가-힣A-Za-z0-9]+(?:과|팀|부|파트|실))(?:\s+|[\s/·:\-,(]+)(.+?)\)?$/
  );
  if (orgMatch) {
    return { team: orgMatch[1].trim(), person: orgMatch[2].trim() };
  }

  // Case 5: Reverse lookup person -> team from tasks in this report
  if (ownerToTeamMap) {
    const direct = ownerToTeamMap.get(cleanOwner);
    if (direct) {
      return { team: direct, person: cleanOwner };
    }
    for (const [assigneeKey, mappedTeam] of ownerToTeamMap.entries()) {
      if (assigneeKey && (cleanOwner.includes(assigneeKey) || assigneeKey.includes(cleanOwner))) {
        return { team: mappedTeam, person: cleanOwner };
      }
    }
  }

  return { team: '', person: cleanOwner };
}

interface ReportVisualContext {
  isPaper: boolean;
  isLined: boolean;
  isHandwriting: boolean;
  fontStyle: ReportFontStyle;
  fontScale: number;
  fontBase: string;
  fontBold: string;
  inkPrimary: string;
  inkSecondary: string;
  inkMuted: string;
  borderColor: string;
  borderStrong: string;
  zebraBg: string;
  rowBg: string;
  metaBg: string;
  cardBg: string;
  emptyBg: string;
}

function sz(basePx: number, scale: number): string {
  const scaled = Math.round((basePx * scale + 1) * 2) / 2;
  return `${scaled}px`;
}

function renderOwnerCellHtml(
  team: string,
  person: string,
  teamId?: string,
  vis?: ReportVisualContext
): string {
  const teamColor = getTeamColor(teamId, team);
  const cleanTeam = team.trim();
  const cleanPerson = person.trim();
  const scale = vis?.fontScale ?? 1;
  const ink = vis?.inkPrimary ?? '#0f172a';
  const personWeight = vis?.isHandwriting ? 400 : 600;
  const teamWeight = 700;

  if (cleanTeam && cleanPerson && cleanPerson !== '-') {
    return `<div style="font-size: ${sz(11.5, scale)}; font-weight: ${teamWeight}; color: ${teamColor}; line-height: 1.3; word-break: keep-all; overflow-wrap: break-word;">${escapeHtml(cleanTeam)}</div><div style="font-size: ${sz(12, scale)}; font-weight: ${personWeight}; color: ${ink}; line-height: 1.3; margin-top: 2px; word-break: keep-all; overflow-wrap: break-word;">${escapeHtml(cleanPerson)}</div>`;
  }
  if (cleanTeam) {
    return `<div style="font-size: ${sz(12, scale)}; font-weight: ${teamWeight}; color: ${teamColor}; line-height: 1.35; word-break: keep-all;">${escapeHtml(cleanTeam)}</div>`;
  }
  return `<div style="font-size: ${sz(12, scale)}; font-weight: ${personWeight}; color: ${ink}; line-height: 1.35; word-break: keep-all; overflow-wrap: break-word;">${escapeHtml(cleanPerson || '-')}</div>`;
}

function extractComparisonTokens(text: string): string[] {
  const cleaned = stripEmphasisMarkers(text)
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/[-·•▪‣*.,:/~()]/g, ' ')
    .replace(
      /(?:금일|금주|익일|차주|기준|동반성장부|등록|업무|일정|진행완료|진행예정|진행|예정임|예정|완료임|완료|추진함|추진|상태임|모두|관련|총\s*\d+건|\d+건)/g,
      ' '
    )
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

  if (!cleaned) return [];
  return Array.from(
    new Set(
      cleaned
        .split(' ')
        .map((t) => t.trim())
        .filter((t) => t.length >= 2)
    )
  );
}

function isNearDuplicateLine(a: string, b: string): boolean {
  const normA = stripEmphasisMarkers(a)
    .replace(/^[-·•▪‣*]\s+/, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
  const normB = stripEmphasisMarkers(b)
    .replace(/^[-·•▪‣*]\s+/, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
  if (!normA || !normB) return false;
  if (normA === normB) return true;
  if (normA.length >= 10 && (normA.includes(normB) || normB.includes(normA))) {
    return true;
  }

  const tokensA = extractComparisonTokens(a);
  const tokensB = extractComparisonTokens(b);
  if (tokensA.length < 2 || tokensB.length < 2) return false;

  const setB = new Set(tokensB);
  let overlap = 0;
  for (const tok of tokensA) {
    if (setB.has(tok)) overlap++;
  }
  const minLen = Math.min(tokensA.length, tokensB.length);
  return minLen > 0 && overlap / minLen >= 0.65;
}

/**
 * Prevents duplication between Section 1's executiveSummary and keyHighlights.
 * - If executiveSummary has multiple bullet lines alongside keyHighlights, keeps only the
 *   overarching overview line in executiveSummary and merges distinct details into highlights.
 * - Removes any highlight line that duplicates another highlight or repeats executiveSummary.
 */
export function dedupeExecutiveSection(
  executiveSummary: string,
  keyHighlights: string[]
): { executiveSummary: string; keyHighlights: string[] } {
  const rawSummaryLines = String(executiveSummary || '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  const rawHighlights = (Array.isArray(keyHighlights) ? keyHighlights : [])
    .map((h) => String(h || '').replace(/^[-·•▪‣*]\s+/, '').trim())
    .filter(Boolean);

  let summaryLines = [...rawSummaryLines];
  let candidateHighlights = [...rawHighlights];

  // When both summary (multi-line) and highlights exist, keep the first summary line as the
  // crisp overarching statement and filter out any redundant extra summary lines that repeat highlights.
  if (summaryLines.length > 1 && candidateHighlights.length > 0) {
    const keptSummary: string[] = [];
    for (let i = 0; i < summaryLines.length; i++) {
      const line = summaryLines[i];
      const cleanedLine = line.replace(/^[-·•▪‣*]\s+/, '').trim();
      const overlapsHighlight = candidateHighlights.some((h) =>
        isNearDuplicateLine(cleanedLine, h)
      );
      if (i === 0 && !overlapsHighlight) {
        keptSummary.push(cleanedLine);
      } else if (!overlapsHighlight) {
        // Move extra distinct summary bullet into highlights to keep a single unified list
        candidateHighlights.unshift(cleanedLine);
      }
    }
    summaryLines = keptSummary.length > 0 ? keptSummary : [summaryLines[0].replace(/^[-·•▪‣*]\s+/, '').trim()];
  } else if (summaryLines.length === 1 && candidateHighlights.length > 0) {
    // Strip leading dash from a 1-line overarching summary so it reads cleanly above bullets
    summaryLines = [summaryLines[0].replace(/^[-·•▪‣*]\s+/, '').trim()];
  }

  const finalSummary = summaryLines.join('\n').trim();

  // Deduplicate highlights against each other AND against the summary line(s)
  const uniqueHighlights: string[] = [];
  for (const h of candidateHighlights) {
    const cleanH = h.replace(/^[-·•▪‣*]\s+/, '').trim();
    if (!cleanH) continue;
    const dupWithSummary = summaryLines.some((s) => isNearDuplicateLine(s, cleanH));
    if (dupWithSummary) continue;
    const dupWithPrev = uniqueHighlights.some((prev) => isNearDuplicateLine(prev, cleanH));
    if (dupWithPrev) continue;
    uniqueHighlights.push(cleanH);
  }

  return {
    executiveSummary: finalSummary,
    keyHighlights: uniqueHighlights,
  };
}


function toShortSlashDate(raw: string | undefined | null): string {
  const clean = cleanReportText(raw).replace(/[-.]/g, '/');
  if (!clean) return '';
  const fullMatch = clean.match(/^(?:19|20)\d{2}\/(\d{1,2}\/\d{1,2})$/);
  if (fullMatch) return fullMatch[1];
  return clean.length >= 10 && clean[4] === '/' ? clean.slice(5) : clean;
}

function formatTaskScheduleParts(task: ReportTaskItem): { datePart: string; timePart: string } {
  const start = cleanReportText(task.startDate);
  const end = cleanReportText(task.endDate);
  const startShort = toShortSlashDate(start);
  const endShort = toShortSlashDate(end);
  const datePart =
    startShort && startShort === endShort
      ? startShort
      : startShort && endShort
        ? `${startShort} ~ ${endShort}`
        : startShort || endShort;
  const startTime = cleanReportText(task.startTime);
  const endTime = cleanReportText(task.endTime);
  const timePart =
    startTime && endTime
      ? `${startTime}~${endTime}`
      : startTime || '';
  return { datePart, timePart };
}

function formatTaskSchedule(task: ReportTaskItem): string {
  const { datePart, timePart } = formatTaskScheduleParts(task);
  return [datePart, timePart].filter(Boolean).join(' ');
}

function renderTaskRows(
  tasks: ReportTaskItem[],
  emptyMessage: string,
  showStatusBadge = false,
  vis?: ReportVisualContext
): string {
  const colSpan = showStatusBadge ? 5 : 4;
  const scale = vis?.fontScale ?? 1;
  const border = vis?.borderColor ?? '#cbd5e1';
  const inkPrimary = vis?.inkPrimary ?? '#0f172a';
  const inkSecondary = vis?.inkSecondary ?? '#334155';
  const inkMuted = vis?.inkMuted ?? '#64748b';
  const isPaper = vis?.isPaper ?? false;

  if (tasks.length === 0) {
    return `
      <tr>
        <td colspan="${colSpan}" style="padding: 18px 16px; text-align: center; vertical-align: middle; color: ${inkMuted}; font-size: ${sz(12.5, scale)}; border: 1px solid ${border}; background-color: ${vis?.emptyBg ?? '#f8fafc'}; word-break: keep-all;">${escapeHtml(emptyMessage)}</td>
      </tr>
    `;
  }

  return tasks
    .map((task, idx) => {
      const bg = idx % 2 === 1 ? (vis?.zebraBg ?? '#f8fafc') : (vis?.rowBg ?? '#ffffff');
      const cleanedAiSummary = cleanReportText(task.aiSummary);
      const cleanedDesc = cleanReportText(task.description);
      const rawDetail =
        cleanedAiSummary && cleanedAiSummary !== '-'
          ? cleanedAiSummary
          : cleanedDesc
            ? cleanedDesc
            : '-';
      const detailText =
        rawDetail === '-' ? '-' : ensureDetailHyphens(formatSentenceText(rawDetail));
      const titleText = formatSentenceText(task.title);
      const cleanLocation = formatPureDateString(task.location);
      const { datePart, timePart } = formatTaskScheduleParts(task);
      const owner = parseOwnerDisplay(task.assignee, task.teamName);
      const dateColor = isPaper ? '#1B4D89' : '#1D4ED8';
      const timeColor = isPaper ? '#0F766E' : '#0E7490';
      const dateStroke = vis?.fontStyle === 'handwriting' ? ' -webkit-text-stroke: 0.32px currentColor;' : '';
      const timeStroke = vis?.fontStyle === 'handwriting' ? ' -webkit-text-stroke: 0.28px currentColor;' : '';
      const locationStr = cleanLocation
        ? `<div style="margin-top: 3px; font-size: ${sz(11, scale)}; font-weight: 400; color: ${inkMuted}; line-height: 1.32; word-break: keep-all; overflow-wrap: break-word;">${escapeHtml(cleanLocation)}</div>`
        : '';
      const focusMark = task.isFocus
        ? `<span style="display: inline-block; margin-right: 5px; padding: 1px 6px; font-size: ${sz(10, Math.min(scale, 1.2))}; font-weight: 700; color: #9a3412; background-color: ${isPaper ? 'rgba(217, 119, 6, 0.12)' : '#fef3c7'}; border: 1px solid ${isPaper ? 'rgba(180, 83, 9, 0.45)' : '#fcd34d'}; border-radius: 3px; vertical-align: middle; white-space: nowrap;">핵심</span>`
        : '';

      const isCompleted = task.status === 'completed';
      const statusBadgeCell = showStatusBadge
        ? `<td style="padding: 10px 6px; text-align: center; vertical-align: middle; border: 1px solid ${border}; white-space: nowrap;"><span style="display: inline-block; padding: 2px 7px; font-size: ${sz(11, Math.min(scale, 1.2))}; font-weight: 700; color: ${
            isCompleted ? '#166534' : '#1e40af'
          }; background-color: ${
            isPaper
              ? isCompleted
                ? 'rgba(22, 163, 74, 0.10)'
                : 'rgba(29, 78, 216, 0.09)'
              : isCompleted
                ? '#dcfce7'
                : '#dbeafe'
          }; border: 1px solid ${
            isPaper
              ? isCompleted
                ? 'rgba(22, 101, 52, 0.42)'
                : 'rgba(30, 64, 175, 0.38)'
              : isCompleted
                ? '#86efac'
                : '#93c5fd'
          }; border-radius: 3px; white-space: nowrap;">${
            isCompleted ? '진행완료' : '진행예정'
          }</span></td>`
        : '';

      const titleEmphasisStyle = task.isFocus
        ? getKeyPointBoldStyle(vis)
        : `font-weight: ${vis?.isHandwriting ? 400 : 700}; color: ${inkPrimary};`;
      const renderedTitle = task.isFocus
        ? escapeHtml(stripEmphasisMarkers(titleText))
        : renderRichInlineHtml(titleText, vis, false);

      return `
        <tr style="background-color: ${bg};">
          ${statusBadgeCell}
          <td style="padding: 10px 8px; text-align: center; vertical-align: middle; border: 1px solid ${border}; word-break: keep-all; overflow-wrap: break-word;">${renderOwnerCellHtml(owner.team, owner.person, task.teamId, vis)}</td>
          <td style="padding: 10px 12px; text-align: left; vertical-align: middle; font-size: ${sz(12.5, scale)}; ${titleEmphasisStyle} border: 1px solid ${border}; line-height: 1.45; word-break: keep-all; overflow-wrap: break-word;">${focusMark}${renderedTitle}</td>
          <td style="padding: 10px 12px; text-align: left; vertical-align: middle; font-size: ${sz(12, scale)}; font-weight: 400; color: ${inkSecondary}; border: 1px solid ${border}; line-height: 1.52; word-break: keep-all; overflow-wrap: break-word;">${renderMultilineHtml(detailText, vis)}</td>
          <td style="padding: 10px 8px; text-align: center; vertical-align: middle; font-size: ${sz(11.5, scale)}; font-weight: 400; color: ${inkSecondary}; border: 1px solid ${border}; font-variant-numeric: tabular-nums; line-height: 1.35; word-break: keep-all; overflow-wrap: break-word;">${datePart ? `<div style="font-weight: 700; color: ${dateColor};${dateStroke}">${escapeHtml(datePart)}</div>` : ''}${timePart ? `<div style="font-size: ${sz(11, scale)}; font-weight: 700; color: ${timeColor}; margin-top: 2px;${timeStroke}">${escapeHtml(timePart)}</div>` : ''}${locationStr}</td>
        </tr>
      `;
    })
    .join('');
}

const PAPER_GRAIN_SVG_URI =
  "data:image/svg+xml,%3Csvg%20xmlns%3D%27http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%27%20width%3D%27220%27%20height%3D%27220%27%20viewBox%3D%270%200%20220%20220%27%3E%3Cfilter%20id%3D%27p%27%3E%3CfeTurbulence%20type%3D%27fractalNoise%27%20baseFrequency%3D%270.82%27%20numOctaves%3D%273%27%20stitchTiles%3D%27stitch%27%2F%3E%3CfeColorMatrix%20type%3D%27saturate%27%20values%3D%270%27%2F%3E%3C%2Ffilter%3E%3Crect%20width%3D%27220%27%20height%3D%27220%27%20filter%3D%27url(%23p)%27%20opacity%3D%270.055%27%2F%3E%3C%2Fsvg%3E";

export function buildExecutiveReportHtml(
  draft: AIReportDraft,
  options: {
    includeCta?: boolean;
    forPrint?: boolean;
    forEmail?: boolean;
    paperStyle?: ReportPaperStyle;
    fontStyle?: ReportFontStyle;
    paperTextureUrl?: string;
  } = {}
): string {
  const {
    includeCta = false,
    forPrint = false,
    forEmail = false,
    paperStyle = 'paper',
    fontStyle = 'handwriting',
    paperTextureUrl = '',
  } = options;
  const isWeekly = draft.reportType === 'weekly';
  const isPaper = paperStyle === 'paper' || paperStyle === 'lined';
  const isLined = paperStyle === 'lined';
  const isHandwriting = fontStyle === 'handwriting' || fontStyle === 'neatHand';

  const fontScale =
    fontStyle === 'handwriting' ? 1.68 : fontStyle === 'neatHand' ? 1.38 : 1.0;

  const fontBase =
    fontStyle === 'handwriting'
      ? "'Nanum Pen Script', 'Gaegu', 'Pretendard', 'Apple SD Gothic Neo', cursive, sans-serif"
      : fontStyle === 'neatHand'
        ? "'Gaegu', 'Nanum Pen Script', 'Pretendard', 'Apple SD Gothic Neo', cursive, sans-serif"
        : "'HD Medium', 'HDMedium', 'Pretendard', 'Malgun Gothic', 'Apple SD Gothic Neo', sans-serif";
  const fontBold =
    fontStyle === 'handwriting'
      ? "'Nanum Pen Script', 'Gaegu', 'Pretendard', 'Apple SD Gothic Neo', cursive, sans-serif"
      : fontStyle === 'neatHand'
        ? "'Gaegu', 'Nanum Pen Script', 'Pretendard', 'Apple SD Gothic Neo', cursive, sans-serif"
        : "'HD Bold', 'HDBold', 'Pretendard', 'Malgun Gothic', 'Apple SD Gothic Neo', sans-serif";

  const vis: ReportVisualContext = {
    isPaper,
    isLined,
    isHandwriting,
    fontStyle,
    fontScale,
    fontBase,
    fontBold,
    inkPrimary: isPaper ? '#12100E' : '#0f172a',
    inkSecondary: isPaper ? '#1E1A16' : '#334155',
    inkMuted: isPaper ? '#3E372F' : '#64748b',
    borderColor: isPaper ? '#BFB29E' : '#cbd5e1',
    borderStrong: isPaper ? '#8E806D' : '#94a3b8',
    zebraBg: isPaper ? 'rgba(138, 118, 92, 0.055)' : '#f8fafc',
    rowBg: isPaper ? 'transparent' : '#ffffff',
    metaBg: isPaper ? 'rgba(138, 118, 92, 0.11)' : '#f1f5f9',
    cardBg: isPaper ? 'rgba(244, 236, 222, 0.56)' : '#f8fafc',
    emptyBg: isPaper ? 'rgba(138, 118, 92, 0.045)' : '#f8fafc',
  };

  // Distinct visual identity & terminology per report type (Daily vs Weekly)
  const themeAccent = isPaper
    ? isWeekly
      ? '#16324F'
      : '#1B4965'
    : isWeekly
      ? '#0A2540'
      : '#0369A1';
  const themeSubAccent = isPaper
    ? isWeekly
      ? '#1E6B47'
      : '#266182'
    : isWeekly
      ? '#008C45'
      : '#0284C7';
  const tableHeaderBg = isPaper
    ? isWeekly
      ? 'rgba(22, 50, 79, 0.90)'
      : 'rgba(27, 73, 101, 0.90)'
    : isWeekly
      ? '#0A2540'
      : '#0C4A6E';
  const tableHeaderText = isPaper ? '#FBF7EE' : '#ffffff';
  const subHeaderBg = isPaper
    ? isWeekly
      ? 'rgba(62, 56, 48, 0.88)'
      : 'rgba(38, 60, 84, 0.88)'
    : isWeekly
      ? '#334155'
      : '#1E3A5F';
  const upcomingHeaderBg = isPaper
    ? isWeekly
      ? 'rgba(24, 82, 62, 0.88)'
      : 'rgba(42, 52, 66, 0.88)'
    : isWeekly
      ? '#065F46'
      : '#1E293B';

  const reportBadge = isWeekly ? '주간 업무 보고서' : '일일 업무 보고서';
  const periodMetaLabel = isWeekly ? '대상 기간' : '기준 일자';
  const kpiLabels = isWeekly
    ? {
        total: '금주 전체 업무',
        completed: '금주 진행완료',
        planned: '금주 진행예정',
        rate: '주간 완료율 / 핵심',
      }
    : {
        total: '금일 전체 업무',
        completed: '금일 진행완료',
        planned: '금일 진행예정',
        rate: '금일 완료율 / 핵심',
      };

  // Unified main task list (completed first, then planned) — eliminates empty redundant tables
  const allPeriodTasks: ReportTaskItem[] = [
    ...draft.completedTasks.map((t) => ({ ...t, status: 'completed' as const })),
    ...draft.inProgressTasks.map((t) => ({ ...t, status: 'todo' as const })),
  ];

  const sectionLabels = isWeekly
    ? {
        summary: '1. 금주 종합 요약 (Weekly Summary)',
        tasks: `2. 금주 업무 추진 현황 (${allPeriodTasks.length}건)`,
        tasksColDetail: '주요 실적 및 추진 내용',
        tasksColTime: '기간 / 장소',
        tasksEmpty: '금주 등록된 업무 없음',
        upcoming: `차주 주요 일정 및 추진 계획 (${draft.upcomingTasks.length}건)`,
        upcomingColDetail: '차주 추진 내용',
        upcomingColTime: '차주 예정 일시',
        upcomingEmpty: '등록된 차주 주요 일정 없음',
        followUp: `주요 이슈 및 협조 요청 (${draft.followUps.length}건)`,
        followUpColItem: '이슈 / 안건',
        followUpColAction: '대응 방안 및 협조 요청',
        closing: '[주간 종합 의견]',
      }
    : {
        summary: '1. 금일 핵심 요약 (Daily Summary)',
        tasks: `2. 금일 업무 현황 (${allPeriodTasks.length}건)`,
        tasksColDetail: '주요 추진 내용',
        tasksColTime: '시간 / 장소',
        tasksEmpty: '금일 등록된 업무 없음',
        upcoming: `익일 주요 일정 (${draft.upcomingTasks.length}건)`,
        upcomingColDetail: '익일 추진 내용',
        upcomingColTime: '예정 일시',
        upcomingEmpty: '등록된 익일 주요 일정 없음',
        followUp: `특이사항 및 협조 요청 (${draft.followUps.length}건)`,
        followUpColItem: '특이사항 / 안건',
        followUpColAction: '조치 및 협조 사항',
        closing: '[금일 종합 의견]',
      };

  // Build assignee -> teamName lookup map from all tasks in this report
  const ownerToTeamMap = new Map<string, string>();
  for (const task of [...allPeriodTasks, ...draft.upcomingTasks]) {
    const cleanAssignee = String(task.assignee || '').trim();
    const cleanTeam = String(task.teamName || '').trim();
    if (cleanAssignee && cleanAssignee !== '-' && cleanTeam) {
      ownerToTeamMap.set(cleanAssignee, cleanTeam);
    }
  }

  const formattedReportTitle = stripEmphasisMarkers(formatSentenceText(draft.reportTitle));
  const formattedPeriodLabel = formatPureDateString(draft.periodLabel);
  const formattedGeneratedAt = formatPureDateString(draft.generatedAt);
  const rawExecutiveSummary = formatSentenceText(draft.executiveSummary);
  const rawHighlights = draft.keyHighlights
    .map((h) => formatSentenceText(h).replace(/^[-·•▪‣*]\s+/, ''))
    .filter(Boolean);
  const {
    executiveSummary: formattedExecutiveSummary,
    keyHighlights: formattedHighlights,
  } = dedupeExecutiveSection(rawExecutiveSummary, rawHighlights);

  const rawClosingNote = formatSentenceText(draft.closingNote);
  const formattedClosingNote =
    rawClosingNote && !isNearDuplicateLine(rawClosingNote, formattedExecutiveSummary)
      ? rawClosingNote
      : '';

  const highlightsHtml =
    formattedHighlights.length > 0
      ? `<div style="${
          formattedExecutiveSummary
            ? `margin-top: 10px; padding-top: 10px; border-top: 1px dashed ${vis.borderColor};`
            : ''
        } color: ${vis.inkPrimary}; font-size: ${sz(13, fontScale)}; line-height: 1.65; word-break: keep-all; overflow-wrap: break-word;">${formattedHighlights
          .map(
            (h, idx) =>
              `<div style="padding-left: 16px; text-indent: -16px;${
                idx > 0 ? ' margin-top: 4px;' : ''
              } word-break: keep-all;"><span style="color: ${themeAccent}; font-weight: 700;">▪</span>&nbsp;${renderRichInlineHtml(h, vis)}</div>`
          )
          .join('')}</div>`
      : '';

  // Compact team breakdown bar for Weekly reports (no repetitive full-text table!)
  const weeklyTeamBarHtml =
    isWeekly && draft.teamSummaries.length > 0
      ? `<div style="margin-top: -14px; margin-bottom: 22px; padding: 9px 14px; background-color: ${vis.cardBg}; border: 1px solid ${vis.borderColor}; border-top: none; font-size: ${sz(12, fontScale)}; color: ${vis.inkSecondary}; text-align: left; line-height: 1.65; word-break: keep-all;">
          <strong style="color: ${themeAccent}; margin-right: 10px;">파트별 분포</strong>${draft.teamSummaries
            .map(
              (ts) =>
                `<span style="display: inline-block; margin-right: 12px; white-space: nowrap;"><strong style="color: ${getTeamColor(
                  undefined,
                  ts.team
                )};">${escapeHtml(cleanReportText(ts.team))}</strong> <span style="color: ${vis.inkMuted}; font-variant-numeric: tabular-nums;">완료 ${
                  ts.completedCount
                } · 예정 ${ts.inProgressCount}</span></span>`
            )
            .join('')}
        </div>`
      : '';

  // Dynamic section numbering: 1. 요약 -> 2. 금일/금주 업무 현황 -> 3. 익일/차주 일정 (if applicable) -> 4. 특이사항/이슈 (only if non-empty)
  let nextSectionNum = 3;
  const showUpcomingSection = isWeekly || draft.upcomingTasks.length > 0;
  const upcomingSectionNum = showUpcomingSection ? nextSectionNum++ : 0;
  const showFollowUpSection = draft.followUps.length > 0;
  const followUpSectionNum = showFollowUpSection ? nextSectionNum++ : 0;

  const sectionTitleStyle = `font-family: ${fontBold}; font-size: ${sz(14.5, fontScale)}; font-weight: 700; color: ${themeAccent}; padding-bottom: 6px; border-bottom: ${isPaper ? `1.5px solid ${themeAccent}` : `2px solid ${themeAccent}`}; margin-bottom: 10px; word-break: keep-all;`;

  const upcomingSectionHtml = showUpcomingSection
    ? `
        <div style="margin-bottom: 22px;">
          <div style="${sectionTitleStyle}">
            ${upcomingSectionNum}. ${escapeHtml(sectionLabels.upcoming)}
          </div>
          <table style="width: 100%; border-collapse: collapse; table-layout: fixed; font-family: ${fontBase};">
            <thead>
              <tr style="background-color: ${upcomingHeaderBg}; color: ${tableHeaderText};">
                <th style="width: 16%; padding: 9px 8px; font-size: ${sz(12, fontScale)}; font-weight: 700; text-align: center; vertical-align: middle; border: 1px solid ${upcomingHeaderBg}; white-space: nowrap;">담당</th>
                <th style="width: 26%; padding: 9px 10px; font-size: ${sz(12, fontScale)}; font-weight: 700; text-align: center; vertical-align: middle; border: 1px solid ${upcomingHeaderBg}; white-space: nowrap;">업무명</th>
                <th style="width: 41%; padding: 9px 10px; font-size: ${sz(12, fontScale)}; font-weight: 700; text-align: center; vertical-align: middle; border: 1px solid ${upcomingHeaderBg}; white-space: nowrap;">${escapeHtml(sectionLabels.upcomingColDetail)}</th>
                <th style="width: 17%; padding: 9px 8px; font-size: ${sz(12, fontScale)}; font-weight: 700; text-align: center; vertical-align: middle; border: 1px solid ${upcomingHeaderBg}; white-space: nowrap;">${escapeHtml(sectionLabels.upcomingColTime)}</th>
              </tr>
            </thead>
            <tbody>
              ${renderTaskRows(draft.upcomingTasks, sectionLabels.upcomingEmpty, false, vis)}
            </tbody>
          </table>
        </div>
      `
    : '';

  const followUpSectionHtml = showFollowUpSection
    ? `
        <div style="margin-bottom: 20px;">
          <div style="${sectionTitleStyle}">
            ${followUpSectionNum}. ${escapeHtml(sectionLabels.followUp)}
          </div>
          <table style="width: 100%; border-collapse: collapse; table-layout: fixed; font-family: ${fontBase};">
            <thead>
              <tr style="background-color: ${subHeaderBg}; color: ${tableHeaderText};">
                <th style="width: 10%; padding: 9px 6px; font-size: ${sz(12, fontScale)}; font-weight: 700; text-align: center; vertical-align: middle; border: 1px solid ${subHeaderBg}; white-space: nowrap;">중요도</th>
                <th style="width: 16%; padding: 9px 8px; font-size: ${sz(12, fontScale)}; font-weight: 700; text-align: center; vertical-align: middle; border: 1px solid ${subHeaderBg}; white-space: nowrap;">담당</th>
                <th style="width: 27%; padding: 9px 10px; font-size: ${sz(12, fontScale)}; font-weight: 700; text-align: center; vertical-align: middle; border: 1px solid ${subHeaderBg}; white-space: nowrap;">${escapeHtml(sectionLabels.followUpColItem)}</th>
                <th style="width: 47%; padding: 9px 10px; font-size: ${sz(12, fontScale)}; font-weight: 700; text-align: center; vertical-align: middle; border: 1px solid ${subHeaderBg}; white-space: nowrap;">${escapeHtml(sectionLabels.followUpColAction)}</th>
              </tr>
            </thead>
            <tbody>
              ${draft.followUps
                .map((fu, idx) => {
                  const pColor =
                    fu.priority === '높음'
                      ? '#991b1b'
                      : fu.priority === '보통'
                        ? '#92400e'
                        : '#475569';
                  const pBg = isPaper
                    ? fu.priority === '높음'
                      ? 'rgba(185, 28, 28, 0.10)'
                      : fu.priority === '보통'
                        ? 'rgba(180, 83, 9, 0.10)'
                        : 'rgba(100, 116, 139, 0.10)'
                    : fu.priority === '높음'
                      ? '#fee2e2'
                      : fu.priority === '보통'
                        ? '#fef3c7'
                        : '#f1f5f9';
                  const owner = parseOwnerDisplay(fu.owner, undefined, ownerToTeamMap);
                  const isHighPriority = fu.priority === '높음';
                  const itemStyle = isHighPriority
                    ? getKeyPointBoldStyle(vis)
                    : `font-weight: ${isHandwriting ? 400 : 700}; color: ${vis.inkPrimary};`;
                  const renderedItem = isHighPriority
                    ? escapeHtml(stripEmphasisMarkers(formatSentenceText(fu.item)))
                    : renderMultilineHtml(formatSentenceText(fu.item), vis);
                  return `
                    <tr style="background-color: ${idx % 2 === 1 ? vis.zebraBg : vis.rowBg};">
                      <td style="padding: 10px 8px; text-align: center; vertical-align: middle; border: 1px solid ${vis.borderColor}; width: 10%; white-space: nowrap;"><span style="display: inline-block; padding: 2px 8px; font-size: ${sz(11, Math.min(fontScale, 1.2))}; font-weight: 700; color: ${pColor}; background-color: ${pBg}; border: ${isPaper ? `1px solid ${pColor}55` : 'none'}; border-radius: 3px; white-space: nowrap;">${escapeHtml(fu.priority)}</span></td>
                      <td style="padding: 10px 8px; text-align: center; vertical-align: middle; border: 1px solid ${vis.borderColor}; width: 16%; word-break: keep-all; overflow-wrap: break-word;">${renderOwnerCellHtml(owner.team, owner.person, undefined, vis)}</td>
                      <td style="padding: 10px 12px; text-align: left; vertical-align: middle; font-size: ${sz(12.5, fontScale)}; ${itemStyle} border: 1px solid ${vis.borderColor}; width: 27%; line-height: 1.48; word-break: keep-all; overflow-wrap: break-word;">${renderedItem}</td>
                      <td style="padding: 10px 12px; text-align: left; vertical-align: middle; font-size: ${sz(12, fontScale)}; font-weight: 400; color: ${vis.inkSecondary}; border: 1px solid ${vis.borderColor}; line-height: 1.58; word-break: keep-all; overflow-wrap: break-word;">${renderMultilineHtml(formatSentenceText(fu.action), vis)}</td>
                    </tr>
                  `;
                })
                .join('')}
            </tbody>
          </table>
        </div>
      `
    : '';

  const ctaHtml = includeCta
    ? `
      <div style="margin-top: 26px; text-align: center;">
        <a href="https://dongban-board.onrender.com" style="display: inline-block; padding: 12px 26px; background-color: #008C45; color: #ffffff; text-decoration: none; font-family: ${fontBold}; font-weight: 700; border-radius: 6px; font-size: ${sz(14, Math.min(fontScale, 1.15))}; word-break: keep-all;">
          동반성장부 통합 업무 워크스페이스 바로 가기
        </a>
      </div>
    `
    : '';

  // Build layered real-paper background CSS (macro cotton paper photo + warm ivory glaze + subtle fiber grain + optional notebook ruling)
  let paperBackgroundCss = 'background-color: #ffffff;';
  if (isPaper) {
    const bgLayers: string[] = [];
    const bgSizes: string[] = [];
    const bgPositions: string[] = [];
    const bgRepeats: string[] = [];

    if (isLined) {
      // Faint notebook horizontal lines + subtle vertical left margin guide
      bgLayers.push(
        'linear-gradient(90deg, transparent 0px, transparent 54px, rgba(185, 92, 76, 0.20) 54px, rgba(185, 92, 76, 0.20) 55.5px, transparent 55.5px)'
      );
      bgSizes.push('100% 100%');
      bgPositions.push('0 0');
      bgRepeats.push('no-repeat');

      bgLayers.push(
        'repeating-linear-gradient(180deg, transparent 0px, transparent 31px, rgba(138, 120, 96, 0.17) 31px, rgba(138, 120, 96, 0.17) 32px)'
      );
      bgSizes.push('100% 32px');
      bgPositions.push('0 28px');
      bgRepeats.push('repeat');
    }

    // Soft top-to-bottom warm archival daylight sheen
    bgLayers.push(
      'linear-gradient(180deg, rgba(252, 249, 242, 0.48) 0%, rgba(248, 243, 232, 0.36) 52%, rgba(242, 235, 220, 0.54) 100%)'
    );
    bgSizes.push('100% 100%');
    bgPositions.push('0 0');
    bgRepeats.push('no-repeat');

    // Fine cotton paper cellulose grain SVG overlay (no double quotes inside style attribute!)
    bgLayers.push(`url(${PAPER_GRAIN_SVG_URI})`);
    bgSizes.push('220px 220px');
    bgPositions.push('0 0');
    bgRepeats.push('repeat');

    if (paperTextureUrl) {
      // Zoom into center 72% of macro paper photograph so outer table edge is completely cropped out
      const safeTextureUrl = paperTextureUrl.replace(/"/g, '%22').replace(/'/g, '%27');
      bgLayers.push(`url('${safeTextureUrl}')`);
      bgSizes.push('142% 142%');
      bgPositions.push('center center');
      bgRepeats.push('no-repeat');
    }

    paperBackgroundCss = [
      'background-color: #FAF6EC;',
      `background-image: ${bgLayers.join(', ')};`,
      `background-size: ${bgSizes.join(', ')};`,
      `background-position: ${bgPositions.join(', ')};`,
      `background-repeat: ${bgRepeats.join(', ')};`,
    ].join(' ');
  }

  const paperPaddingLeft = isLined ? '54px' : forPrint ? '26px' : '34px';
  const paperPaddingRight = forPrint ? '26px' : '34px';
  const paperPaddingY = forPrint ? '24px' : '34px';

  const containerStyle = forPrint
    ? `width: 100%; max-width: 100%; margin: 0; padding: ${paperPaddingY} ${paperPaddingRight} ${paperPaddingY} ${paperPaddingLeft}; ${paperBackgroundCss} font-family: ${fontBase}; font-weight: 400; color: ${vis.inkPrimary}; word-break: keep-all; overflow-wrap: break-word;`
    : isPaper
      ? `width: 100%; max-width: 960px; margin: 4px auto 28px auto; padding: ${paperPaddingY} ${paperPaddingRight} ${paperPaddingY} ${paperPaddingLeft}; ${paperBackgroundCss} border: 1px solid #D8CEBC; border-radius: 2px; font-family: ${fontBase}; font-weight: 400; color: ${vis.inkPrimary}; box-shadow: inset 0 0 46px rgba(132, 108, 76, 0.085), inset 0 1px 0 rgba(255, 255, 255, 0.85), 0 1px 2px rgba(45, 36, 24, 0.14), 0 9px 0 -4px #F1EADE, 0 9px 2px -3px rgba(45, 36, 24, 0.16), 0 18px 0 -8px #E7DEC9, 0 18px 3px -7px rgba(45, 36, 24, 0.14), 0 24px 48px -14px rgba(38, 29, 18, 0.28); word-break: keep-all; overflow-wrap: break-word;`
      : `width: 100%; max-width: 960px; margin: 0 auto 20px auto; padding: 32px 34px; background-color: #ffffff; border: 1px solid #cbd5e1; border-radius: 8px; font-family: ${fontBase}; font-weight: 400; color: #0f172a; box-shadow: 0 4px 20px rgba(15, 23, 42, 0.06); word-break: keep-all; overflow-wrap: break-word;`;

  const authorShort = cleanReportText(draft.authorName);
  const signatureInkColor = isPaper ? '#1D3557' : '#334155';

  // Distinct header approval/badge block: Weekly has formal 3-tier approval box (담당/과장/부서장); Daily has streamlined 2-tier check box (작성/확인)
  const approvalBoxHtml = isWeekly
    ? `
      <table style="width: 100%; border-collapse: collapse; table-layout: fixed; font-family: ${fontBase}; font-size: ${sz(11, Math.min(fontScale, 1.45))}; text-align: center;">
        <tr style="background-color: ${vis.metaBg}; color: ${vis.inkSecondary};">
          <th style="border: 1px solid ${vis.borderStrong}; padding: 5px 4px; width: 33.3%; font-weight: 700; text-align: center; vertical-align: middle; white-space: nowrap;">담 당</th>
          <th style="border: 1px solid ${vis.borderStrong}; padding: 5px 4px; width: 33.3%; font-weight: 700; text-align: center; vertical-align: middle; white-space: nowrap;">과 장</th>
          <th style="border: 1px solid ${vis.borderStrong}; padding: 5px 4px; width: 33.3%; font-weight: 700; text-align: center; vertical-align: middle; white-space: nowrap;">부서장</th>
        </tr>
        <tr>
          <td style="border: 1px solid ${vis.borderStrong}; height: 46px; padding: 4px; color: ${signatureInkColor}; font-size: ${sz(11.5, fontScale)}; font-weight: ${isHandwriting ? 400 : 600}; text-align: center; vertical-align: middle; word-break: keep-all;">${authorShort ? escapeHtml(authorShort) : ''}</td>
          <td style="border: 1px solid ${vis.borderStrong}; height: 46px; text-align: center; vertical-align: middle;"></td>
          <td style="border: 1px solid ${vis.borderStrong}; height: 46px; text-align: center; vertical-align: middle;"></td>
        </tr>
      </table>
    `
    : `
      <table style="width: 100%; border-collapse: collapse; table-layout: fixed; font-family: ${fontBase}; font-size: ${sz(11, Math.min(fontScale, 1.45))}; text-align: center;">
        <tr style="background-color: ${isPaper ? vis.metaBg : '#f0f9ff'}; color: ${isPaper ? vis.inkSecondary : '#0c4a6e'};">
          <th style="border: 1px solid ${vis.borderStrong}; padding: 5px 4px; width: 50%; font-weight: 700; text-align: center; vertical-align: middle; white-space: nowrap;">작 성</th>
          <th style="border: 1px solid ${vis.borderStrong}; padding: 5px 4px; width: 50%; font-weight: 700; text-align: center; vertical-align: middle; white-space: nowrap;">확 인</th>
        </tr>
        <tr>
          <td style="border: 1px solid ${vis.borderStrong}; height: 42px; padding: 4px; color: ${signatureInkColor}; font-size: ${sz(11.5, fontScale)}; font-weight: ${isHandwriting ? 400 : 600}; text-align: center; vertical-align: middle; word-break: keep-all;">${authorShort ? escapeHtml(authorShort) : ''}</td>
          <td style="border: 1px solid ${vis.borderStrong}; height: 42px; text-align: center; vertical-align: middle;"></td>
        </tr>
      </table>
    `;

  const bodyHtml = `
    <div style="${containerStyle}">
      <!-- Top Institutional Double Ink Rule (Paper) / Gradient Bar (Plain) -->
      ${
        isPaper
          ? `<div style="border-top: 2.5px solid ${themeAccent}; border-bottom: 1px solid ${themeSubAccent}; height: 5px; margin-bottom: 20px; opacity: 0.85;"></div>`
          : `<div style="height: 5px; background: linear-gradient(90deg, ${themeAccent} 0%, ${themeSubAccent} 100%); margin-bottom: 20px; border-radius: 2px;"></div>`
      }

      <!-- Formal Header + Approval Box -->
      <table style="width: 100%; border-collapse: collapse; margin-bottom: 16px; font-family: ${fontBase};">
        <tr>
          <td style="vertical-align: middle; text-align: left; padding-right: 16px; word-break: keep-all;">
            <div style="font-family: ${fontBold}; font-size: ${sz(11.5, Math.min(fontScale, 1.45))}; font-weight: 700; color: ${themeSubAccent}; letter-spacing: 0.6px; margin-bottom: 4px;">
              HD HYUNDAI SAMHO · ${escapeHtml(draft.departmentName)} &nbsp;|&nbsp; ${isWeekly ? 'WEEKLY REPORT' : 'DAILY BRIEF'}
            </div>
            <h1 style="font-family: ${fontBold}; font-size: ${sz(22, Math.min(fontScale, 1.6))}; font-weight: ${isHandwriting ? 700 : 800}; color: ${themeAccent}; margin: 0 0 7px 0; line-height: 1.25; letter-spacing: ${isHandwriting ? '0px' : '-0.4px'}; word-break: keep-all;">${escapeHtml(formattedReportTitle)}</h1>
            <div style="font-family: ${fontBase}; font-size: ${sz(12.5, fontScale)}; color: ${vis.inkMuted}; line-height: 1.45; word-break: keep-all;">
              <span style="display: inline-block; padding: 1px 7px; border-radius: 3px; background-color: ${isPaper ? 'rgba(22, 50, 79, 0.08)' : isWeekly ? '#e0f2fe' : '#f0f9ff'}; border: ${isPaper ? `1px solid ${themeAccent}40` : 'none'}; color: ${themeAccent}; font-weight: 700; font-size: ${sz(11.5, Math.min(fontScale, 1.45))}; margin-right: 6px;">${escapeHtml(reportBadge)}</span>
              ${escapeHtml(periodMetaLabel)}: <span style="color: ${vis.inkPrimary}; font-weight: ${isHandwriting ? 400 : 700}; font-variant-numeric: tabular-nums;">${escapeHtml(formattedPeriodLabel)}</span>
            </div>
          </td>
          <td style="vertical-align: middle; width: ${isWeekly ? '252px' : '186px'};">
            ${approvalBoxHtml}
          </td>
        </tr>
      </table>

      <!-- Document Metadata Table -->
      <table style="width: 100%; border-collapse: collapse; table-layout: fixed; margin-bottom: 18px; font-family: ${fontBase}; font-size: ${sz(12, fontScale)};">
        <tr>
          <td style="width: 16%; padding: 7px 8px; background-color: ${vis.metaBg}; font-weight: 700; color: ${vis.inkSecondary}; text-align: center; vertical-align: middle; border: 1px solid ${vis.borderColor}; word-break: keep-all;">문서번호</td>
          <td style="width: 34%; padding: 7px 10px; color: ${vis.inkPrimary}; text-align: left; vertical-align: middle; border: 1px solid ${vis.borderColor}; font-variant-numeric: tabular-nums; word-break: keep-all; overflow-wrap: break-word;">${escapeHtml(cleanReportText(draft.docNumber))}</td>
          <td style="width: 16%; padding: 7px 8px; background-color: ${vis.metaBg}; font-weight: 700; color: ${vis.inkSecondary}; text-align: center; vertical-align: middle; border: 1px solid ${vis.borderColor}; word-break: keep-all;">작성일시</td>
          <td style="width: 34%; padding: 7px 10px; color: ${vis.inkPrimary}; text-align: left; vertical-align: middle; border: 1px solid ${vis.borderColor}; font-variant-numeric: tabular-nums; word-break: keep-all; overflow-wrap: break-word;">${escapeHtml(formattedGeneratedAt)}</td>
        </tr>
        <tr>
          <td style="padding: 7px 8px; background-color: ${vis.metaBg}; font-weight: 700; color: ${vis.inkSecondary}; text-align: center; vertical-align: middle; border: 1px solid ${vis.borderColor}; word-break: keep-all;">보고범위</td>
          <td style="padding: 7px 10px; color: ${vis.inkPrimary}; text-align: left; vertical-align: middle; border: 1px solid ${vis.borderColor}; word-break: keep-all; overflow-wrap: break-word;">${escapeHtml(cleanReportText(draft.scopeLabel))}</td>
          <td style="padding: 7px 8px; background-color: ${vis.metaBg}; font-weight: 700; color: ${vis.inkSecondary}; text-align: center; vertical-align: middle; border: 1px solid ${vis.borderColor}; word-break: keep-all;">${authorShort ? '작성자' : '보고부서'}</td>
          <td style="padding: 7px 10px; color: ${vis.inkPrimary}; text-align: left; vertical-align: middle; border: 1px solid ${vis.borderColor}; word-break: keep-all; overflow-wrap: break-word;">${authorShort ? `${escapeHtml(cleanReportText(draft.departmentName))} ${escapeHtml(authorShort)}` : escapeHtml(cleanReportText(draft.departmentName))}</td>
        </tr>
      </table>

      <!-- Executive KPI Strip -->
      <table style="width: 100%; border-collapse: collapse; margin-bottom: ${weeklyTeamBarHtml ? '14px' : '22px'}; table-layout: fixed; font-family: ${fontBase};">
        <tr>
          <td style="padding: 10px 8px; border: 1px solid ${vis.borderColor}; background-color: ${isPaper ? 'rgba(138, 118, 92, 0.06)' : '#f8fafc'}; text-align: center; vertical-align: middle; word-break: keep-all;">
            <div style="font-size: ${sz(11.5, Math.min(fontScale, 1.48))}; font-weight: 700; color: ${vis.inkMuted}; margin-bottom: 2px;">${escapeHtml(kpiLabels.total)}</div>
            <div style="font-family: ${fontBold}; font-size: ${sz(19, Math.min(fontScale, 1.52))}; font-weight: 800; color: ${themeAccent}; font-variant-numeric: tabular-nums;">${draft.metrics.total}건</div>
          </td>
          <td style="padding: 10px 8px; border: 1px solid ${vis.borderColor}; background-color: ${isPaper ? 'rgba(22, 138, 72, 0.07)' : '#f0fdf4'}; text-align: center; vertical-align: middle; word-break: keep-all;">
            <div style="font-size: ${sz(11.5, Math.min(fontScale, 1.48))}; font-weight: 700; color: #166534; margin-bottom: 2px;">${escapeHtml(kpiLabels.completed)}</div>
            <div style="font-family: ${fontBold}; font-size: ${sz(19, Math.min(fontScale, 1.52))}; font-weight: 800; color: #15803d; font-variant-numeric: tabular-nums;">${draft.metrics.completed}건</div>
          </td>
          <td style="padding: 10px 8px; border: 1px solid ${vis.borderColor}; background-color: ${isPaper ? 'rgba(29, 78, 216, 0.065)' : '#eff6ff'}; text-align: center; vertical-align: middle; word-break: keep-all;">
            <div style="font-size: ${sz(11.5, Math.min(fontScale, 1.48))}; font-weight: 700; color: #1e40af; margin-bottom: 2px;">${escapeHtml(kpiLabels.planned)}</div>
            <div style="font-family: ${fontBold}; font-size: ${sz(19, Math.min(fontScale, 1.52))}; font-weight: 800; color: #1d4ed8; font-variant-numeric: tabular-nums;">${draft.metrics.inProgress}건</div>
          </td>
          <td style="padding: 10px 8px; border: 1px solid ${vis.borderColor}; background-color: ${isPaper ? 'rgba(180, 83, 9, 0.07)' : '#fffbeb'}; text-align: center; vertical-align: middle; word-break: keep-all;">
            <div style="font-size: ${sz(11.5, Math.min(fontScale, 1.48))}; font-weight: 700; color: #92400e; margin-bottom: 2px;">${escapeHtml(kpiLabels.rate)}</div>
            <div style="font-family: ${fontBold}; font-size: ${sz(19, Math.min(fontScale, 1.52))}; font-weight: 800; color: #b45309; font-variant-numeric: tabular-nums; line-height: 1.25;">${draft.metrics.completionRate}% <span style="display: inline-block; font-size: ${sz(12, Math.min(fontScale, 1.42))}; font-weight: 700;">(핵심 ${draft.metrics.focus})</span></div>
          </td>
        </tr>
      </table>

      ${weeklyTeamBarHtml}

      <!-- Section 1: Executive Summary (Concise 1-line overview; no task duplication) -->
      <div style="margin-bottom: 22px;">
        <div style="${sectionTitleStyle}">
          ${escapeHtml(sectionLabels.summary)}
        </div>
        <div style="background-color: ${vis.cardBg}; border: 1px solid ${vis.borderColor}; border-radius: 3px; padding: 13px 16px; text-align: left;">
          <div style="margin: 0; font-size: ${sz(13.5, fontScale)}; color: ${vis.inkPrimary}; line-height: 1.58; font-weight: ${isHandwriting ? 400 : 500}; word-break: keep-all; overflow-wrap: break-word;">${renderMultilineHtml(formattedExecutiveSummary, vis)}</div>
          ${highlightsHtml}
        </div>
      </div>

      <!-- Section 2: Unified Period Tasks Table (Status badge distinguishes 진행완료 vs 진행예정 in 1 clean table) -->
      <div style="margin-bottom: 22px;">
        <div style="${sectionTitleStyle}">
          ${escapeHtml(sectionLabels.tasks)}
        </div>
        <table style="width: 100%; border-collapse: collapse; table-layout: fixed; font-family: ${fontBase};">
          <thead>
            <tr style="background-color: ${tableHeaderBg}; color: ${tableHeaderText};">
              <th style="width: 13%; padding: 9px 6px; font-size: ${sz(12, fontScale)}; font-weight: 700; text-align: center; vertical-align: middle; border: 1px solid ${tableHeaderBg}; white-space: nowrap;">구분</th>
              <th style="width: 15%; padding: 9px 8px; font-size: ${sz(12, fontScale)}; font-weight: 700; text-align: center; vertical-align: middle; border: 1px solid ${tableHeaderBg}; white-space: nowrap;">담당</th>
              <th style="width: 23%; padding: 9px 10px; font-size: ${sz(12, fontScale)}; font-weight: 700; text-align: center; vertical-align: middle; border: 1px solid ${tableHeaderBg}; white-space: nowrap;">업무명</th>
              <th style="width: 32%; padding: 9px 10px; font-size: ${sz(12, fontScale)}; font-weight: 700; text-align: center; vertical-align: middle; border: 1px solid ${tableHeaderBg}; white-space: nowrap;">${escapeHtml(sectionLabels.tasksColDetail)}</th>
              <th style="width: 17%; padding: 9px 8px; font-size: ${sz(12, fontScale)}; font-weight: 700; text-align: center; vertical-align: middle; border: 1px solid ${tableHeaderBg}; white-space: nowrap;">${escapeHtml(sectionLabels.tasksColTime)}</th>
            </tr>
          </thead>
          <tbody>
            ${renderTaskRows(allPeriodTasks, sectionLabels.tasksEmpty, true, vis)}
          </tbody>
        </table>
      </div>

      ${upcomingSectionHtml}

      ${followUpSectionHtml}

      ${
        formattedClosingNote
          ? `
        <div style="margin-top: 18px; padding: 12px 16px; background-color: ${vis.cardBg}; border: 1px solid ${vis.borderColor}; border-radius: 3px; font-size: ${sz(12.5, fontScale)}; color: ${vis.inkSecondary}; line-height: 1.62; text-align: left; word-break: keep-all; overflow-wrap: break-word;">
          <strong style="color: ${themeAccent}; margin-right: 6px;">${escapeHtml(sectionLabels.closing)}</strong>${renderMultilineHtml(formattedClosingNote, vis)}
        </div>
      `
          : ''
      }

      ${ctaHtml}

      <!-- Official Footer -->
      <table style="width: 100%; border-collapse: collapse; margin-top: 22px; border-top: 1px solid ${vis.borderColor}; font-family: ${fontBase};">
        <tr>
          <td style="padding-top: 10px; font-size: ${sz(11, Math.min(fontScale, 1.25))}; color: ${vis.inkMuted}; text-align: left; vertical-align: middle; word-break: keep-all;">HD현대삼호 동반성장부 통합 업무 워크스페이스 작성본</td>
          <td style="padding-top: 10px; font-size: ${sz(11, Math.min(fontScale, 1.25))}; color: ${vis.inkMuted}; text-align: right; vertical-align: middle; font-variant-numeric: tabular-nums; white-space: nowrap;">${escapeHtml(cleanReportText(draft.docNumber))}</td>
        </tr>
      </table>
    </div>
  `;

  if (forPrint) {
    return `<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(formattedReportTitle)}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Gaegu:wght@400;700&family=Nanum+Pen+Script&display=swap" />
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard/dist/web/static/pretendard.css" />
  <style>
    @page { size: A4; margin: 12mm 10mm; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    body { margin: 0; padding: 0; background: ${isPaper ? '#FAF6EC' : '#ffffff'}; word-break: keep-all; overflow-wrap: break-word; }
    table { page-break-inside: auto; }
    tr { page-break-inside: avoid; page-break-after: auto; }
    th, td { vertical-align: middle; word-break: keep-all; overflow-wrap: break-word; }
  </style>
</head>
<body>${bodyHtml}</body>
</html>`;
  }

  if (forEmail) {
    return `<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(formattedReportTitle)}</title>
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Gaegu:wght@400;700&family=Nanum+Pen+Script&display=swap" />
  <style>
    @import url('https://fonts.googleapis.com/css2?family=Gaegu:wght@400;700&family=Nanum+Pen+Script&display=swap');
  </style>
</head>
<body style="margin: 0; padding: 18px 12px; background-color: ${isPaper ? '#EAE3D5' : '#EEF1F5'}; word-break: keep-all;">
  ${bodyHtml}
</body>
</html>`;
  }

  return bodyHtml;
}

/**
 * Wraps a high-resolution captured report image (via CID inline attachment or public HTTPS URL)
 * in a crisp, responsive HTML email layout so Gmail, Outlook, Apple Mail, and corporate mail
 * display the exact web preview (cotton paper texture, Korean handwriting font, bold highlights).
 */
export function buildImageEmailHtml(options: {
  imageSrc: string;
  reportTitle: string;
  periodLabel?: string;
  includeCta?: boolean;
  paperStyle?: ReportPaperStyle;
}): string {
  const {
    imageSrc,
    reportTitle,
    periodLabel = '',
    includeCta = true,
    paperStyle = 'paper',
  } = options;
  const isPaper = paperStyle === 'paper' || paperStyle === 'lined';
  const safeTitle = escapeHtml(stripEmphasisMarkers(cleanReportText(reportTitle)) || 'HD현대삼호 동반성장부 업무 보고서');
  const safePeriod = escapeHtml(formatPureDateString(periodLabel));
  const outerBg = isPaper ? '#E8E1D3' : '#EEF1F5';

  const ctaBlock = includeCta
    ? `
      <tr>
        <td style="padding: 18px 8px 6px 8px; text-align: center;">
          <a href="https://dongban-board.onrender.com" style="display: inline-block; padding: 11px 24px; background-color: #008C45; color: #ffffff; text-decoration: none; font-family: 'Pretendard', 'Malgun Gothic', 'Apple SD Gothic Neo', sans-serif; font-weight: 700; font-size: 13.5px; border-radius: 6px;">
            동반성장부 통합 업무 워크스페이스 바로 가기
          </a>
        </td>
      </tr>
    `
    : '';

  return `<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeTitle}</title>
</head>
<body style="margin: 0; padding: 20px 10px; background-color: ${outerBg}; font-family: 'Pretendard', 'Malgun Gothic', 'Apple SD Gothic Neo', sans-serif;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width: 100%; border-collapse: collapse; background-color: ${outerBg};">
    <tr>
      <td align="center" style="padding: 0;">
        <table role="presentation" width="840" cellspacing="0" cellpadding="0" border="0" style="width: 100%; max-width: 840px; border-collapse: collapse; margin: 0 auto;">
          <tr>
            <td style="padding: 0; text-align: center;">
              <img src="${imageSrc}" alt="${safeTitle}${safePeriod ? ` (${safePeriod})` : ''}" width="840" style="display: block; width: 100%; max-width: 840px; height: auto; margin: 0 auto; border: 1px solid ${isPaper ? '#D5CBB8' : '#CBD5E1'}; border-radius: 4px; background-color: ${isPaper ? '#FAF6EC' : '#ffffff'};" />
            </td>
          </tr>
          ${ctaBlock}
          <tr>
            <td style="padding: 12px 8px 4px 8px; text-align: center; font-size: 11.5px; color: #64748B; line-height: 1.5;">
              HD현대삼호 동반성장부 통합 업무 워크스페이스에서 발송된 공식 보고서입니다.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function formatPlainTaskDetailLines(t: ReportTaskItem): string[] {
  const ai = cleanReportText(t.aiSummary);
  const desc = cleanReportText(t.description);
  const raw = ai && ai !== '-' ? ai : desc ? desc : '-';
  if (raw === '-') return [];
  const formatted = ensureDetailHyphens(stripEmphasisMarkers(formatSentenceText(raw)));
  if (!formatted || formatted === '-') return [];
  let hasSeenHyphen = false;
  return formatted
    .split('\n')
    .filter((line) => line.trim() !== '')
    .map((line) => {
      const parsed = parseListLine(line.trim());
      if (parsed.kind === 'hyphen') {
        hasSeenHyphen = true;
        return `    - ${parsed.body}`;
      }
      if (parsed.kind === 'sub') {
        return `${hasSeenHyphen ? '      ' : '    '}${parsed.marker} ${parsed.body}`;
      }
      return `    - ${parsed.body}`;
    });
}

export function buildExecutiveReportPlainText(draft: AIReportDraft): string {
  const isWeekly = draft.reportType === 'weekly';
  const allPeriodTasks: ReportTaskItem[] = [
    ...draft.completedTasks.map((t) => ({ ...t, status: 'completed' as const })),
    ...draft.inProgressTasks.map((t) => ({ ...t, status: 'todo' as const })),
  ];

  const lines: string[] = [];
  const formattedTitle = stripEmphasisMarkers(formatSentenceText(draft.reportTitle));
  const formattedPeriod = formatPureDateString(draft.periodLabel);
  const formattedGeneratedAt = formatPureDateString(draft.generatedAt);
  const rawExecSummary = stripEmphasisMarkers(formatSentenceText(draft.executiveSummary));
  const rawPlainHighlights = draft.keyHighlights
    .map((item) => stripEmphasisMarkers(formatSentenceText(item)).replace(/^[-·•▪‣*]\s+/, ''))
    .filter(Boolean);
  const {
    executiveSummary: formattedExecSummary,
    keyHighlights: dedupedPlainHighlights,
  } = dedupeExecutiveSection(rawExecSummary, rawPlainHighlights);
  const rawClosingNote = stripEmphasisMarkers(formatSentenceText(draft.closingNote));
  const formattedClosingNote =
    rawClosingNote && !isNearDuplicateLine(rawClosingNote, formattedExecSummary)
      ? rawClosingNote
      : '';

  lines.push(`============================================================`);
  lines.push(`[HD현대삼호 ${cleanReportText(draft.departmentName)}] ${formattedTitle}`);
  lines.push(
    `문서번호: ${cleanReportText(draft.docNumber)} | ${isWeekly ? '대상기간' : '기준일자'}: ${formattedPeriod}`
  );
  const plainAuthor = cleanReportText(draft.authorName);
  lines.push(
    plainAuthor
      ? `보고범위: ${cleanReportText(draft.scopeLabel)} | 작성자: ${plainAuthor} | 작성일시: ${formattedGeneratedAt}`
      : `보고범위: ${cleanReportText(draft.scopeLabel)} | 작성일시: ${formattedGeneratedAt}`
  );
  lines.push(`============================================================`);
  lines.push(
    `■ ${isWeekly ? '금주' : '금일'} 현황: 전체 ${draft.metrics.total}건 (진행완료 ${draft.metrics.completed}건 · 진행예정 ${draft.metrics.inProgress}건 · 완료율 ${draft.metrics.completionRate}% · 핵심 ${draft.metrics.focus}건)`
  );
  if (isWeekly && draft.teamSummaries.length > 0) {
    lines.push(
      `  파트별 분포: ${draft.teamSummaries
        .map(
          (ts) =>
            `${cleanReportText(ts.team)}(완료 ${ts.completedCount}/예정 ${ts.inProgressCount})`
        )
        .join(', ')}`
    );
  }
  lines.push('');
  lines.push(`1. ${isWeekly ? '금주 종합 요약' : '금일 핵심 요약'}`);
  if (formattedExecSummary) lines.push(formattedExecSummary);
  for (const h of dedupedPlainHighlights) {
    lines.push(`  - ${h}`);
  }
  lines.push('');
  lines.push(
    `2. ${isWeekly ? '금주 업무 추진 현황' : '금일 업무 현황'} (${allPeriodTasks.length}건)`
  );
  if (allPeriodTasks.length === 0) {
    lines.push(`  - ${isWeekly ? '금주' : '금일'} 등록된 업무 없음`);
  } else {
    for (const t of allPeriodTasks) {
      const statusLabel = t.status === 'completed' ? '진행완료' : '진행예정';
      const detailLines = formatPlainTaskDetailLines(t);
      const scheduleStr = formatTaskSchedule(t);
      const metaParts = [`담당: ${cleanReportText(t.assignee) || '-'}`, scheduleStr]
        .filter(Boolean)
        .join(', ');
      lines.push(
        `  - [${statusLabel}][${cleanReportText(t.teamName)}] ${stripEmphasisMarkers(formatSentenceText(t.title))} (${metaParts})`
      );
      for (const dl of detailLines) lines.push(dl);
    }
  }

  let nextNum = 3;
  if (isWeekly || draft.upcomingTasks.length > 0) {
    lines.push('');
    lines.push(
      `${nextNum++}. ${
        isWeekly ? '차주 주요 일정 및 추진 계획' : '익일 주요 일정'
      } (${draft.upcomingTasks.length}건)`
    );
    if (draft.upcomingTasks.length === 0) {
      lines.push(`  - 등록된 ${isWeekly ? '차주' : '익일'} 주요 일정 없음`);
    } else {
      for (const t of draft.upcomingTasks) {
        const detailLines = formatPlainTaskDetailLines(t);
        const scheduleStr = formatTaskSchedule(t);
        const metaParts = [`담당: ${cleanReportText(t.assignee) || '-'}`, scheduleStr]
          .filter(Boolean)
          .join(', ');
        lines.push(`  - [${cleanReportText(t.teamName)}] ${stripEmphasisMarkers(formatSentenceText(t.title))} (${metaParts})`);
        for (const dl of detailLines) lines.push(dl);
      }
    }
  }

  if (draft.followUps.length > 0) {
    lines.push('');
    lines.push(
      `${nextNum++}. ${isWeekly ? '주요 이슈 및 협조 요청' : '특이사항 및 협조 요청'} (${draft.followUps.length}건)`
    );
    for (const fu of draft.followUps) {
      lines.push(
        `  - [${fu.priority}] ${stripEmphasisMarkers(formatSentenceText(fu.item))} (${cleanReportText(fu.owner) || '-'}): ${stripEmphasisMarkers(formatSentenceText(fu.action))}`
      );
    }
  }

  if (formattedClosingNote) {
    lines.push('');
    lines.push(`[${isWeekly ? '주간' : '금일'} 종합 의견] ${formattedClosingNote}`);
  }
  return lines.join('\n');
}

