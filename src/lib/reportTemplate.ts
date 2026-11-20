export type ReportTaskStatus = 'todo' | 'in_progress' | 'completed';
export type ReportType = 'daily' | 'weekly';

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
  referenceDate: string,
  currentTimeHHMM?: string
): ReportTaskStatus {
  if (
    task.status === 'completed' ||
    task.status === 'in_progress' ||
    task.status === 'todo'
  ) {
    return task.status;
  }

  // Automatic status inference for tasks without an explicit status flag
  if (task.endDate < referenceDate) {
    return 'completed';
  }
  if (task.startDate > referenceDate) {
    return 'todo';
  }
  if (
    task.endDate === referenceDate &&
    task.endTime &&
    currentTimeHHMM &&
    task.endTime <= currentTimeHHMM
  ) {
    return 'completed';
  }
  return 'in_progress';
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

function formatSentenceText(str: string | undefined | null): string {
  return normalizeSentenceDates(cleanReportText(str));
}

function renderMultilineHtml(str: string | undefined | null): string {
  const cleaned = cleanReportText(str);
  if (!cleaned) return '';
  return escapeHtml(cleaned).replace(/\n/g, '<br />');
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

function renderOwnerCellHtml(
  team: string,
  person: string,
  teamId?: string
): string {
  const teamColor = getTeamColor(teamId, team);
  const cleanTeam = team.trim();
  const cleanPerson = person.trim();

  if (cleanTeam && cleanPerson && cleanPerson !== '-') {
    return `<div style="font-size: 11.5px; font-weight: 700; color: ${teamColor}; line-height: 1.35; word-break: keep-all; overflow-wrap: break-word;">${escapeHtml(cleanTeam)}</div><div style="font-size: 12px; font-weight: 600; color: #0f172a; line-height: 1.35; margin-top: 3px; word-break: keep-all; overflow-wrap: break-word;">${escapeHtml(cleanPerson)}</div>`;
  }
  if (cleanTeam) {
    return `<div style="font-size: 12px; font-weight: 700; color: ${teamColor}; line-height: 1.4; word-break: keep-all;">${escapeHtml(cleanTeam)}</div>`;
  }
  return `<div style="font-size: 12px; font-weight: 600; color: #0f172a; line-height: 1.4; word-break: keep-all; overflow-wrap: break-word;">${escapeHtml(cleanPerson || '-')}</div>`;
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

function renderTaskRows(tasks: ReportTaskItem[], emptyMessage: string): string {
  if (tasks.length === 0) {
    return `
      <tr>
        <td colspan="4" style="padding: 20px 16px; text-align: center; vertical-align: middle; color: #64748b; font-size: 12.5px; border: 1px solid #cbd5e1; background-color: #f8fafc; word-break: keep-all;">${escapeHtml(emptyMessage)}</td>
      </tr>
    `;
  }

  return tasks
    .map((task, idx) => {
      const bg = idx % 2 === 1 ? '#f8fafc' : '#ffffff';
      const cleanedAiSummary = cleanReportText(task.aiSummary);
      const cleanedDesc = cleanReportText(task.description);
      const rawDetail =
        cleanedAiSummary && cleanedAiSummary !== '-'
          ? cleanedAiSummary
          : cleanedDesc
            ? cleanedDesc
            : '-';
      const detailText = rawDetail === '-' ? '-' : formatSentenceText(rawDetail);
      const titleText = formatSentenceText(task.title);
      const cleanLocation = formatPureDateString(task.location);
      const { datePart, timePart } = formatTaskScheduleParts(task);
      const owner = parseOwnerDisplay(task.assignee, task.teamName);
      const locationStr = cleanLocation
        ? `<div style="margin-top: 3px; font-size: 11px; color: #64748b; line-height: 1.35; word-break: keep-all; overflow-wrap: break-word;">${escapeHtml(cleanLocation)}</div>`
        : '';
      const focusMark = task.isFocus
        ? `<span style="display: inline-block; margin-right: 5px; padding: 1px 6px; font-size: 10px; font-weight: 700; color: #b45309; background-color: #fef3c7; border: 1px solid #fcd34d; border-radius: 3px; vertical-align: middle; white-space: nowrap;">핵심</span>`
        : '';

      return `
        <tr style="background-color: ${bg};">
          <td style="padding: 10px 8px; text-align: center; vertical-align: middle; border: 1px solid #cbd5e1; word-break: keep-all; overflow-wrap: break-word;">${renderOwnerCellHtml(owner.team, owner.person, task.teamId)}</td>
          <td style="padding: 10px 12px; text-align: left; vertical-align: middle; font-size: 12.5px; font-weight: 700; color: #0f172a; border: 1px solid #cbd5e1; line-height: 1.5; word-break: keep-all; overflow-wrap: break-word;">${focusMark}${escapeHtml(titleText)}</td>
          <td style="padding: 10px 12px; text-align: left; vertical-align: middle; font-size: 12px; color: #334155; border: 1px solid #cbd5e1; line-height: 1.6; word-break: keep-all; overflow-wrap: break-word;">${renderMultilineHtml(detailText)}</td>
          <td style="padding: 10px 8px; text-align: center; vertical-align: middle; font-size: 11.5px; color: #334155; border: 1px solid #cbd5e1; font-variant-numeric: tabular-nums; line-height: 1.4; word-break: keep-all;">${datePart ? `<div style="font-weight: 600; color: #0f172a; white-space: nowrap;">${escapeHtml(datePart)}</div>` : ''}${timePart ? `<div style="font-size: 11px; color: #475569; margin-top: 2px; white-space: nowrap;">${escapeHtml(timePart)}</div>` : ''}${locationStr}</td>
        </tr>
      `;
    })
    .join('');
}

export function buildExecutiveReportHtml(
  draft: AIReportDraft,
  options: { includeCta?: boolean; forPrint?: boolean } = {}
): string {
  const { includeCta = false, forPrint = false } = options;
  const fontBase =
    "'HD Medium', 'HDMedium', 'Pretendard', 'Malgun Gothic', 'Apple SD Gothic Neo', sans-serif";
  const fontBold =
    "'HD Bold', 'HDBold', 'Pretendard', 'Malgun Gothic', 'Apple SD Gothic Neo', sans-serif";

  const reportBadge =
    draft.reportType === 'weekly' ? '주간 업무 보고서' : '일일 업무 보고서';

  // Build assignee -> teamName lookup map from all tasks in this report
  const ownerToTeamMap = new Map<string, string>();
  for (const task of [
    ...draft.completedTasks,
    ...draft.inProgressTasks,
    ...draft.upcomingTasks,
  ]) {
    const cleanAssignee = String(task.assignee || '').trim();
    const cleanTeam = String(task.teamName || '').trim();
    if (cleanAssignee && cleanAssignee !== '-' && cleanTeam) {
      ownerToTeamMap.set(cleanAssignee, cleanTeam);
    }
  }

  const formattedReportTitle = formatSentenceText(draft.reportTitle);
  const formattedPeriodLabel = formatPureDateString(draft.periodLabel);
  const formattedGeneratedAt = formatPureDateString(draft.generatedAt);
  const formattedExecutiveSummary = formatSentenceText(draft.executiveSummary);
  const formattedHighlights = draft.keyHighlights
    .map((h) => formatSentenceText(h))
    .filter(Boolean);
  const formattedCompletedOverview = formatSentenceText(draft.completedOverview);
  const formattedInProgressOverview = formatSentenceText(draft.inProgressOverview);
  const formattedClosingNote = formatSentenceText(draft.closingNote);

  const highlightsHtml =
    formattedHighlights.length > 0
      ? `<ul style="margin: 10px 0 0 0; padding-left: 18px; color: #1e293b; font-size: 13px; line-height: 1.75; word-break: keep-all; overflow-wrap: break-word;">${formattedHighlights
          .map(
            (h) =>
              `<li style="margin-bottom: 4px; word-break: keep-all;">${renderMultilineHtml(h)}</li>`
          )
          .join('')}</ul>`
      : '';

  const teamRowsHtml =
    draft.teamSummaries.length > 0
      ? draft.teamSummaries
          .map(
            (ts, idx) => `
          <tr style="background-color: ${idx % 2 === 1 ? '#f8fafc' : '#ffffff'};">
            <td style="padding: 10px 10px; text-align: center; vertical-align: middle; font-size: 12px; font-weight: 700; color: ${getTeamColor(undefined, ts.team)}; border: 1px solid #cbd5e1; width: 16%; word-break: keep-all; white-space: nowrap;">${escapeHtml(cleanReportText(ts.team))}</td>
            <td style="padding: 10px 10px; text-align: center; vertical-align: middle; font-size: 12px; color: #334155; border: 1px solid #cbd5e1; width: 18%; font-variant-numeric: tabular-nums; white-space: nowrap;">완료 <strong style="color: #047857;">${ts.completedCount}</strong> <span style="color: #94a3b8;">/</span> 진행 <strong style="color: #1d4ed8;">${ts.inProgressCount}</strong></td>
            <td style="padding: 10px 12px; text-align: left; vertical-align: middle; font-size: 12.5px; color: #334155; border: 1px solid #cbd5e1; line-height: 1.6; word-break: keep-all; overflow-wrap: break-word;">${renderMultilineHtml(formatSentenceText(ts.summary))}</td>
          </tr>
        `
          )
          .join('')
      : '';

  const followUpRowsHtml =
    draft.followUps.length > 0
      ? draft.followUps
          .map((fu, idx) => {
            const pColor =
              fu.priority === '높음'
                ? '#b91c1c'
                : fu.priority === '보통'
                  ? '#b45309'
                  : '#475569';
            const pBg =
              fu.priority === '높음'
                ? '#fee2e2'
                : fu.priority === '보통'
                  ? '#fef3c7'
                  : '#f1f5f9';
            const owner = parseOwnerDisplay(fu.owner, undefined, ownerToTeamMap);
            return `
              <tr style="background-color: ${idx % 2 === 1 ? '#f8fafc' : '#ffffff'};">
                <td style="padding: 10px 8px; text-align: center; vertical-align: middle; border: 1px solid #cbd5e1; width: 10%; white-space: nowrap;"><span style="display: inline-block; padding: 2px 8px; font-size: 11px; font-weight: 700; color: ${pColor}; background-color: ${pBg}; border-radius: 3px; white-space: nowrap;">${escapeHtml(fu.priority)}</span></td>
                <td style="padding: 10px 8px; text-align: center; vertical-align: middle; border: 1px solid #cbd5e1; width: 16%; word-break: keep-all; overflow-wrap: break-word;">${renderOwnerCellHtml(owner.team, owner.person)}</td>
                <td style="padding: 10px 12px; text-align: left; vertical-align: middle; font-size: 12.5px; font-weight: 700; color: #0f172a; border: 1px solid #cbd5e1; width: 27%; line-height: 1.5; word-break: keep-all; overflow-wrap: break-word;">${renderMultilineHtml(formatSentenceText(fu.item))}</td>
                <td style="padding: 10px 12px; text-align: left; vertical-align: middle; font-size: 12px; color: #334155; border: 1px solid #cbd5e1; line-height: 1.6; word-break: keep-all; overflow-wrap: break-word;">${renderMultilineHtml(formatSentenceText(fu.action))}</td>
              </tr>
            `;
          })
          .join('')
      : `
        <tr>
          <td colspan="4" style="padding: 18px 16px; text-align: center; vertical-align: middle; color: #64748b; font-size: 12.5px; border: 1px solid #cbd5e1; background-color: #f8fafc; word-break: keep-all;">특이 리스크 또는 긴급 협조 요청 사항 없음 (정상 추진 중)</td>
        </tr>
      `;

  const upcomingSectionHtml =
    draft.upcomingTasks.length > 0
      ? `
        <div style="margin-top: 24px;">
          <div style="font-family: ${fontBold}; font-size: 14px; font-weight: 700; color: #0a2540; padding-bottom: 6px; border-bottom: 2px solid #0a2540; margin-bottom: 10px; word-break: keep-all;">
            ${draft.teamSummaries.length > 0 ? '6' : '5'}. 예정 및 익일 주요 일정 (${draft.upcomingTasks.length}건)
          </div>
          <table style="width: 100%; border-collapse: collapse; table-layout: fixed;">
            <thead>
              <tr style="background-color: #1e293b; color: #ffffff;">
                <th style="width: 16%; padding: 9px 8px; font-size: 12px; font-weight: 700; text-align: center; vertical-align: middle; border: 1px solid #1e293b; white-space: nowrap;">담당</th>
                <th style="width: 26%; padding: 9px 10px; font-size: 12px; font-weight: 700; text-align: center; vertical-align: middle; border: 1px solid #1e293b; white-space: nowrap;">업무명</th>
                <th style="width: 41%; padding: 9px 10px; font-size: 12px; font-weight: 700; text-align: center; vertical-align: middle; border: 1px solid #1e293b; white-space: nowrap;">주요 추진 내용</th>
                <th style="width: 17%; padding: 9px 8px; font-size: 12px; font-weight: 700; text-align: center; vertical-align: middle; border: 1px solid #1e293b; white-space: nowrap;">예정 일시</th>
              </tr>
            </thead>
            <tbody>
              ${renderTaskRows(draft.upcomingTasks, '등록된 예정 일정이 없습니다.')}
            </tbody>
          </table>
        </div>
      `
      : '';

  const ctaHtml = includeCta
    ? `
      <div style="margin-top: 28px; text-align: center;">
        <a href="https://dongban-board.onrender.com" style="display: inline-block; padding: 12px 26px; background-color: #008C45; color: #ffffff; text-decoration: none; font-family: ${fontBold}; font-weight: 700; border-radius: 6px; font-size: 14px; word-break: keep-all;">
          동반성장부 통합 업무 워크스페이스 바로 가기
        </a>
      </div>
    `
    : '';

  const containerStyle = forPrint
    ? `max-width: 100%; margin: 0; padding: 24px 28px; background-color: #ffffff; font-family: ${fontBase}; color: #0f172a; word-break: keep-all; overflow-wrap: break-word;`
    : `max-width: 880px; margin: 0 auto; padding: 36px 36px; background-color: #ffffff; border: 1px solid #cbd5e1; border-radius: 8px; font-family: ${fontBase}; color: #0f172a; box-shadow: 0 4px 20px rgba(15, 23, 42, 0.06); word-break: keep-all; overflow-wrap: break-word;`;

  const authorShort = String(draft.authorName || '').trim();

  const bodyHtml = `
    <div style="${containerStyle}">
      <!-- Top Institutional Accent Bar -->
      <div style="height: 5px; background-color: #0a2540; margin-bottom: 22px; border-radius: 2px;"></div>

      <!-- Formal Header + Approval Box -->
      <table style="width: 100%; border-collapse: collapse; margin-bottom: 18px;">
        <tr>
          <td style="vertical-align: middle; text-align: left; padding-right: 18px; word-break: keep-all;">
            <div style="font-family: ${fontBold}; font-size: 11px; font-weight: 700; color: #0284c7; letter-spacing: 0.8px; margin-bottom: 5px;">
              HD HYUNDAI SAMHO · ${escapeHtml(draft.departmentName)}
            </div>
            <h1 style="font-family: ${fontBold}; font-size: 21px; font-weight: 800; color: #0a2540; margin: 0 0 7px 0; line-height: 1.35; letter-spacing: -0.4px; word-break: keep-all;">${escapeHtml(formattedReportTitle)}</h1>
            <div style="font-size: 12.5px; color: #475569; line-height: 1.5; word-break: keep-all;">
              ${escapeHtml(reportBadge)} &nbsp;|&nbsp; 대상 기간: <strong style="color: #0f172a; font-variant-numeric: tabular-nums;">${escapeHtml(formattedPeriodLabel)}</strong>
            </div>
          </td>
          <td style="vertical-align: middle; width: 228px;">
            <table style="width: 100%; border-collapse: collapse; table-layout: fixed; font-size: 11px; text-align: center;">
              <tr style="background-color: #f1f5f9; color: #334155;">
                <th style="border: 1px solid #94a3b8; padding: 5px 4px; width: 33.3%; font-weight: 700; text-align: center; vertical-align: middle; white-space: nowrap;">담 당</th>
                <th style="border: 1px solid #94a3b8; padding: 5px 4px; width: 33.3%; font-weight: 700; text-align: center; vertical-align: middle; white-space: nowrap;">과 장</th>
                <th style="border: 1px solid #94a3b8; padding: 5px 4px; width: 33.3%; font-weight: 700; text-align: center; vertical-align: middle; white-space: nowrap;">부서장</th>
              </tr>
              <tr>
                <td style="border: 1px solid #94a3b8; height: 44px; padding: 4px; color: #475569; font-size: 11px; font-weight: 600; text-align: center; vertical-align: middle; word-break: keep-all;">${escapeHtml(authorShort)}</td>
                <td style="border: 1px solid #94a3b8; height: 44px; text-align: center; vertical-align: middle;"></td>
                <td style="border: 1px solid #94a3b8; height: 44px; text-align: center; vertical-align: middle;"></td>
              </tr>
            </table>
          </td>
        </tr>
      </table>

      <!-- Document Metadata Table -->
      <table style="width: 100%; border-collapse: collapse; table-layout: fixed; margin-bottom: 22px; font-size: 12px;">
        <tr>
          <td style="width: 14%; padding: 8px 10px; background-color: #f1f5f9; font-weight: 700; color: #334155; text-align: center; vertical-align: middle; border: 1px solid #cbd5e1; white-space: nowrap;">문서번호</td>
          <td style="width: 36%; padding: 8px 12px; color: #0f172a; text-align: left; vertical-align: middle; border: 1px solid #cbd5e1; font-variant-numeric: tabular-nums; word-break: keep-all;">${escapeHtml(cleanReportText(draft.docNumber))}</td>
          <td style="width: 14%; padding: 8px 10px; background-color: #f1f5f9; font-weight: 700; color: #334155; text-align: center; vertical-align: middle; border: 1px solid #cbd5e1; white-space: nowrap;">작성일시</td>
          <td style="width: 36%; padding: 8px 12px; color: #0f172a; text-align: left; vertical-align: middle; border: 1px solid #cbd5e1; font-variant-numeric: tabular-nums; word-break: keep-all;">${escapeHtml(formattedGeneratedAt)}</td>
        </tr>
        <tr>
          <td style="padding: 8px 10px; background-color: #f1f5f9; font-weight: 700; color: #334155; text-align: center; vertical-align: middle; border: 1px solid #cbd5e1; white-space: nowrap;">보고범위</td>
          <td style="padding: 8px 12px; color: #0f172a; text-align: left; vertical-align: middle; border: 1px solid #cbd5e1; word-break: keep-all;">${escapeHtml(cleanReportText(draft.scopeLabel))}</td>
          <td style="padding: 8px 10px; background-color: #f1f5f9; font-weight: 700; color: #334155; text-align: center; vertical-align: middle; border: 1px solid #cbd5e1; white-space: nowrap;">작성자</td>
          <td style="padding: 8px 12px; color: #0f172a; text-align: left; vertical-align: middle; border: 1px solid #cbd5e1; word-break: keep-all;">${escapeHtml(cleanReportText(draft.departmentName))} ${escapeHtml(cleanReportText(draft.authorName))}</td>
        </tr>
      </table>

      <!-- Executive KPI Strip -->
      <table style="width: 100%; border-collapse: collapse; margin-bottom: 24px; table-layout: fixed;">
        <tr>
          <td style="padding: 12px 10px; border: 1px solid #cbd5e1; background-color: #f8fafc; text-align: center; vertical-align: middle; word-break: keep-all;">
            <div style="font-size: 11px; font-weight: 700; color: #475569; margin-bottom: 4px;">전체 대상 업무</div>
            <div style="font-family: ${fontBold}; font-size: 20px; font-weight: 800; color: #0a2540; font-variant-numeric: tabular-nums;">${draft.metrics.total}건</div>
          </td>
          <td style="padding: 12px 10px; border: 1px solid #cbd5e1; background-color: #f0fdf4; text-align: center; vertical-align: middle; word-break: keep-all;">
            <div style="font-size: 11px; font-weight: 700; color: #166534; margin-bottom: 4px;">완료 업무</div>
            <div style="font-family: ${fontBold}; font-size: 20px; font-weight: 800; color: #15803d; font-variant-numeric: tabular-nums;">${draft.metrics.completed}건</div>
          </td>
          <td style="padding: 12px 10px; border: 1px solid #cbd5e1; background-color: #eff6ff; text-align: center; vertical-align: middle; word-break: keep-all;">
            <div style="font-size: 11px; font-weight: 700; color: #1e40af; margin-bottom: 4px;">진행 중 업무</div>
            <div style="font-family: ${fontBold}; font-size: 20px; font-weight: 800; color: #1d4ed8; font-variant-numeric: tabular-nums;">${draft.metrics.inProgress}건</div>
          </td>
          <td style="padding: 12px 10px; border: 1px solid #cbd5e1; background-color: #fffbeb; text-align: center; vertical-align: middle; word-break: keep-all;">
            <div style="font-size: 11px; font-weight: 700; color: #92400e; margin-bottom: 4px;">완료율 / 핵심업무</div>
            <div style="font-family: ${fontBold}; font-size: 20px; font-weight: 800; color: #b45309; font-variant-numeric: tabular-nums; white-space: nowrap;">${draft.metrics.completionRate}% <span style="font-size: 12px; font-weight: 600;">(핵심 ${draft.metrics.focus})</span></div>
          </td>
        </tr>
      </table>

      <!-- Section 1: Executive Summary -->
      <div style="margin-bottom: 24px;">
        <div style="font-family: ${fontBold}; font-size: 14px; font-weight: 700; color: #0a2540; padding-bottom: 6px; border-bottom: 2px solid #0a2540; margin-bottom: 10px; word-break: keep-all;">
          1. 종합 요약 (Executive Summary)
        </div>
        <div style="background-color: #f8fafc; border: 1px solid #cbd5e1; border-radius: 4px; padding: 14px 18px; text-align: left;">
          <p style="margin: 0; font-size: 13.5px; color: #0f172a; line-height: 1.7; font-weight: 500; word-break: keep-all; overflow-wrap: break-word;">${renderMultilineHtml(formattedExecutiveSummary)}</p>
          ${highlightsHtml}
        </div>
      </div>

      <!-- Section 2: Completed Tasks -->
      <div style="margin-bottom: 24px;">
        <div style="font-family: ${fontBold}; font-size: 14px; font-weight: 700; color: #0a2540; padding-bottom: 6px; border-bottom: 2px solid #0a2540; margin-bottom: 8px; word-break: keep-all;">
          2. 완료 업무 실적 (${draft.completedTasks.length}건)
        </div>
        ${
          formattedCompletedOverview
            ? `<p style="margin: 0 0 10px 0; font-size: 12.5px; color: #334155; line-height: 1.65; text-align: left; word-break: keep-all;">${renderMultilineHtml(formattedCompletedOverview)}</p>`
            : ''
        }
        <table style="width: 100%; border-collapse: collapse; table-layout: fixed;">
          <thead>
            <tr style="background-color: #0a2540; color: #ffffff;">
              <th style="width: 16%; padding: 9px 8px; font-size: 12px; font-weight: 700; text-align: center; vertical-align: middle; border: 1px solid #0a2540; white-space: nowrap;">담당</th>
              <th style="width: 26%; padding: 9px 10px; font-size: 12px; font-weight: 700; text-align: center; vertical-align: middle; border: 1px solid #0a2540; white-space: nowrap;">업무명</th>
              <th style="width: 41%; padding: 9px 10px; font-size: 12px; font-weight: 700; text-align: center; vertical-align: middle; border: 1px solid #0a2540; white-space: nowrap;">주요 실적 및 세부내용</th>
              <th style="width: 17%; padding: 9px 8px; font-size: 12px; font-weight: 700; text-align: center; vertical-align: middle; border: 1px solid #0a2540; white-space: nowrap;">일시 / 장소</th>
            </tr>
          </thead>
          <tbody>
            ${renderTaskRows(draft.completedTasks, '해당 기간 완료로 집계된 업무가 없습니다.')}
          </tbody>
        </table>
      </div>

      <!-- Section 3: In-Progress Tasks -->
      <div style="margin-bottom: 24px;">
        <div style="font-family: ${fontBold}; font-size: 14px; font-weight: 700; color: #0a2540; padding-bottom: 6px; border-bottom: 2px solid #0a2540; margin-bottom: 8px; word-break: keep-all;">
          3. 진행 중인 업무 현황 (${draft.inProgressTasks.length}건)
        </div>
        ${
          formattedInProgressOverview
            ? `<p style="margin: 0 0 10px 0; font-size: 12.5px; color: #334155; line-height: 1.65; text-align: left; word-break: keep-all;">${renderMultilineHtml(formattedInProgressOverview)}</p>`
            : ''
        }
        <table style="width: 100%; border-collapse: collapse; table-layout: fixed;">
          <thead>
            <tr style="background-color: #0a2540; color: #ffffff;">
              <th style="width: 16%; padding: 9px 8px; font-size: 12px; font-weight: 700; text-align: center; vertical-align: middle; border: 1px solid #0a2540; white-space: nowrap;">담당</th>
              <th style="width: 26%; padding: 9px 10px; font-size: 12px; font-weight: 700; text-align: center; vertical-align: middle; border: 1px solid #0a2540; white-space: nowrap;">업무명</th>
              <th style="width: 41%; padding: 9px 10px; font-size: 12px; font-weight: 700; text-align: center; vertical-align: middle; border: 1px solid #0a2540; white-space: nowrap;">진행 현황 및 세부내용</th>
              <th style="width: 17%; padding: 9px 8px; font-size: 12px; font-weight: 700; text-align: center; vertical-align: middle; border: 1px solid #0a2540; white-space: nowrap;">기간 / 장소</th>
            </tr>
          </thead>
          <tbody>
            ${renderTaskRows(draft.inProgressTasks, '현재 진행 중인 업무가 없습니다.')}
          </tbody>
        </table>
      </div>

      ${
        teamRowsHtml
          ? `
      <!-- Section 4: Team Summary -->
      <div style="margin-bottom: 24px;">
        <div style="font-family: ${fontBold}; font-size: 14px; font-weight: 700; color: #0a2540; padding-bottom: 6px; border-bottom: 2px solid #0a2540; margin-bottom: 10px; word-break: keep-all;">
          4. 파트별 추진 현황 요약
        </div>
        <table style="width: 100%; border-collapse: collapse; table-layout: fixed;">
          <thead>
            <tr style="background-color: #334155; color: #ffffff;">
              <th style="width: 16%; padding: 9px 8px; font-size: 12px; font-weight: 700; text-align: center; vertical-align: middle; border: 1px solid #334155; white-space: nowrap;">파트</th>
              <th style="width: 18%; padding: 9px 8px; font-size: 12px; font-weight: 700; text-align: center; vertical-align: middle; border: 1px solid #334155; white-space: nowrap;">추진 현황</th>
              <th style="width: 66%; padding: 9px 12px; font-size: 12px; font-weight: 700; text-align: center; vertical-align: middle; border: 1px solid #334155; white-space: nowrap;">핵심 추진 요약</th>
            </tr>
          </thead>
          <tbody>
            ${teamRowsHtml}
          </tbody>
        </table>
      </div>
      `
          : ''
      }

      <!-- Section 5: Risks, Follow-ups & Next Plan -->
      <div style="margin-bottom: 20px;">
        <div style="font-family: ${fontBold}; font-size: 14px; font-weight: 700; color: #0a2540; padding-bottom: 6px; border-bottom: 2px solid #0a2540; margin-bottom: 10px; word-break: keep-all;">
          ${teamRowsHtml ? '5' : '4'}. 주요 이슈 · 협조 요청 및 향후 추진 계획
        </div>
        <table style="width: 100%; border-collapse: collapse; table-layout: fixed;">
          <thead>
            <tr style="background-color: #334155; color: #ffffff;">
              <th style="width: 10%; padding: 9px 6px; font-size: 12px; font-weight: 700; text-align: center; vertical-align: middle; border: 1px solid #334155; white-space: nowrap;">중요도</th>
              <th style="width: 16%; padding: 9px 8px; font-size: 12px; font-weight: 700; text-align: center; vertical-align: middle; border: 1px solid #334155; white-space: nowrap;">담당</th>
              <th style="width: 27%; padding: 9px 10px; font-size: 12px; font-weight: 700; text-align: center; vertical-align: middle; border: 1px solid #334155; white-space: nowrap;">안건 / 항목</th>
              <th style="width: 47%; padding: 9px 10px; font-size: 12px; font-weight: 700; text-align: center; vertical-align: middle; border: 1px solid #334155; white-space: nowrap;">조치 방안 및 향후 계획</th>
            </tr>
          </thead>
          <tbody>
            ${followUpRowsHtml}
          </tbody>
        </table>
      </div>

      ${upcomingSectionHtml}

      ${
        formattedClosingNote
          ? `
        <div style="margin-top: 20px; padding: 13px 16px; background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 4px; font-size: 12.5px; color: #334155; line-height: 1.65; text-align: left; word-break: keep-all; overflow-wrap: break-word;">
          <strong style="color: #0a2540;">[종합 의견]</strong> ${renderMultilineHtml(formattedClosingNote)}
        </div>
      `
          : ''
      }

      ${ctaHtml}

      <!-- Official Footer -->
      <table style="width: 100%; border-collapse: collapse; margin-top: 24px; border-top: 1px solid #cbd5e1;">
        <tr>
          <td style="padding-top: 10px; font-size: 11px; color: #64748b; text-align: left; vertical-align: middle; word-break: keep-all;">본 보고서는 HD현대삼호 동반성장부 통합 업무 워크스페이스에서 작성되었습니다.</td>
          <td style="padding-top: 10px; font-size: 11px; color: #64748b; text-align: right; vertical-align: middle; font-variant-numeric: tabular-nums; white-space: nowrap;">${escapeHtml(cleanReportText(draft.docNumber))}</td>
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
  <style>
    @page { size: A4; margin: 14mm 12mm; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    body { margin: 0; padding: 0; background: #ffffff; word-break: keep-all; overflow-wrap: break-word; }
    table { page-break-inside: auto; }
    tr { page-break-inside: avoid; page-break-after: auto; }
    th, td { vertical-align: middle; word-break: keep-all; overflow-wrap: break-word; }
  </style>
</head>
<body>${bodyHtml}</body>
</html>`;
  }

  return bodyHtml;
}

function formatPlainTaskDetail(t: ReportTaskItem): string {
  const ai = cleanReportText(t.aiSummary);
  const desc = cleanReportText(t.description);
  const raw = ai && ai !== '-' ? ai : desc ? desc : '-';
  if (raw === '-') return '-';
  return formatSentenceText(raw).replace(/\n+/g, ' / ');
}

export function buildExecutiveReportPlainText(draft: AIReportDraft): string {
  const lines: string[] = [];
  const formattedTitle = formatSentenceText(draft.reportTitle);
  const formattedPeriod = formatPureDateString(draft.periodLabel);
  const formattedGeneratedAt = formatPureDateString(draft.generatedAt);
  const formattedExecSummary = formatSentenceText(draft.executiveSummary);
  const formattedCompletedOverview = formatSentenceText(draft.completedOverview);
  const formattedInProgressOverview = formatSentenceText(draft.inProgressOverview);
  const formattedClosingNote = formatSentenceText(draft.closingNote);

  lines.push(`============================================================`);
  lines.push(`[HD현대삼호 ${cleanReportText(draft.departmentName)}] ${formattedTitle}`);
  lines.push(`문서번호: ${cleanReportText(draft.docNumber)} | 대상기간: ${formattedPeriod}`);
  lines.push(`보고범위: ${cleanReportText(draft.scopeLabel)} | 작성자: ${cleanReportText(draft.authorName)} | 작성일시: ${formattedGeneratedAt}`);
  lines.push(`============================================================`);
  lines.push(
    `■ 업무 현황 요약: 전체 ${draft.metrics.total}건 (완료 ${draft.metrics.completed}건 · 진행 중 ${draft.metrics.inProgress}건 · 완료율 ${draft.metrics.completionRate}% · 핵심 ${draft.metrics.focus}건)`
  );
  lines.push('');
  lines.push(`1. 종합 요약`);
  lines.push(formattedExecSummary);
  for (const h of draft.keyHighlights.map((item) => formatSentenceText(item)).filter(Boolean)) {
    lines.push(`  - ${h}`);
  }
  lines.push('');
  lines.push(`2. 완료 업무 실적 (${draft.completedTasks.length}건)`);
  if (formattedCompletedOverview) lines.push(`  ${formattedCompletedOverview}`);
  if (draft.completedTasks.length === 0) {
    lines.push('  - 해당 기간 완료 업무 없음');
  } else {
    for (const t of draft.completedTasks) {
      const detail = formatPlainTaskDetail(t);
      const scheduleStr = formatTaskSchedule(t);
      const metaParts = [`담당: ${cleanReportText(t.assignee) || '-'}`, scheduleStr].filter(Boolean).join(', ');
      lines.push(`  - [${cleanReportText(t.teamName)}] ${formatSentenceText(t.title)} (${metaParts})`);
      if (detail !== '-') lines.push(`    · ${detail}`);
    }
  }
  lines.push('');
  lines.push(`3. 진행 중인 업무 현황 (${draft.inProgressTasks.length}건)`);
  if (formattedInProgressOverview) lines.push(`  ${formattedInProgressOverview}`);
  if (draft.inProgressTasks.length === 0) {
    lines.push('  - 진행 중인 업무 없음');
  } else {
    for (const t of draft.inProgressTasks) {
      const detail = formatPlainTaskDetail(t);
      const scheduleStr = formatTaskSchedule(t);
      const metaParts = [`담당: ${cleanReportText(t.assignee) || '-'}`, scheduleStr].filter(Boolean).join(', ');
      lines.push(`  - [${cleanReportText(t.teamName)}] ${formatSentenceText(t.title)} (${metaParts})`);
      if (detail !== '-') lines.push(`    · ${detail}`);
    }
  }

  if (draft.teamSummaries.length > 0) {
    lines.push('');
    lines.push(`4. 파트별 추진 현황`);
    for (const ts of draft.teamSummaries) {
      lines.push(
        `  - ${cleanReportText(ts.team)} (완료 ${ts.completedCount} / 진행 ${ts.inProgressCount}): ${formatSentenceText(ts.summary)}`
      );
    }
  }

  lines.push('');
  lines.push(`${draft.teamSummaries.length > 0 ? '5' : '4'}. 주요 이슈 · 협조 요청 및 향후 추진 계획`);
  if (draft.followUps.length === 0) {
    lines.push('  - 특이 이슈 없음 (정상 추진 중)');
  } else {
    for (const fu of draft.followUps) {
      lines.push(
        `  - [${fu.priority}] ${formatSentenceText(fu.item)} (${cleanReportText(fu.owner) || '-'}): ${formatSentenceText(fu.action)}`
      );
    }
  }

  if (draft.upcomingTasks.length > 0) {
    lines.push('');
    lines.push(`${draft.teamSummaries.length > 0 ? '6' : '5'}. 예정 및 익일 주요 일정 (${draft.upcomingTasks.length}건)`);
    for (const t of draft.upcomingTasks) {
      const detail = formatPlainTaskDetail(t);
      const scheduleStr = formatTaskSchedule(t);
      const metaParts = [`담당: ${cleanReportText(t.assignee) || '-'}`, scheduleStr].filter(Boolean).join(', ');
      lines.push(`  - [${cleanReportText(t.teamName)}] ${formatSentenceText(t.title)} (${metaParts})`);
      if (detail !== '-') lines.push(`    · ${detail}`);
    }
  }

  if (formattedClosingNote) {
    lines.push('');
    lines.push(`[종합 의견] ${formattedClosingNote}`);
  }
  return lines.join('\n');
}
