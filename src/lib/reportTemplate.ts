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
    return `
      <div style="font-size: 11.5px; font-weight: 700; color: ${teamColor}; line-height: 1.35; word-break: keep-all; overflow-wrap: break-word;">${escapeHtml(cleanTeam)}</div>
      <div style="font-size: 12px; font-weight: 600; color: #0f172a; line-height: 1.35; margin-top: 3px; word-break: keep-all; overflow-wrap: break-word;">${escapeHtml(cleanPerson)}</div>
    `;
  }
  if (cleanTeam) {
    return `<div style="font-size: 12px; font-weight: 700; color: ${teamColor}; line-height: 1.4; word-break: keep-all;">${escapeHtml(cleanTeam)}</div>`;
  }
  return `<div style="font-size: 12px; font-weight: 600; color: #0f172a; line-height: 1.4; word-break: keep-all; overflow-wrap: break-word;">${escapeHtml(cleanPerson || '-')}</div>`;
}

function formatTaskScheduleParts(task: ReportTaskItem): { datePart: string; timePart: string } {
  const start = String(task.startDate || '');
  const end = String(task.endDate || '');
  const startShort = start.length >= 10 ? start.slice(5) : start;
  const endShort = end.length >= 10 ? end.slice(5) : end;
  const datePart =
    start && start === end
      ? startShort
      : startShort && endShort
        ? `${startShort} ~ ${endShort}`
        : startShort || endShort;
  const timePart =
    task.startTime && task.endTime
      ? `${task.startTime}~${task.endTime}`
      : task.startTime || '';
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
        <td colspan="4" style="padding: 20px 16px; text-align: center; vertical-align: middle; color: #64748b; font-size: 12.5px; border: 1px solid #cbd5e1; background-color: #f8fafc; word-break: keep-all;">
          ${escapeHtml(emptyMessage)}
        </td>
      </tr>
    `;
  }

  return tasks
    .map((task, idx) => {
      const bg = idx % 2 === 1 ? '#f8fafc' : '#ffffff';
      const detailText =
        task.aiSummary && task.aiSummary.trim() !== '-'
          ? task.aiSummary.trim()
          : task.description && task.description.trim()
            ? task.description.trim()
            : '-';
      const { datePart, timePart } = formatTaskScheduleParts(task);
      const owner = parseOwnerDisplay(task.assignee, task.teamName);
      const locationStr = task.location
        ? `<div style="margin-top: 3px; font-size: 11px; color: #64748b; line-height: 1.35; word-break: keep-all; overflow-wrap: break-word;">${escapeHtml(task.location)}</div>`
        : '';
      const focusMark = task.isFocus
        ? `<span style="display: inline-block; margin-right: 5px; padding: 1px 6px; font-size: 10px; font-weight: 700; color: #b45309; background-color: #fef3c7; border: 1px solid #fcd34d; border-radius: 3px; vertical-align: middle; white-space: nowrap;">핵심</span>`
        : '';

      return `
        <tr style="background-color: ${bg};">
          <td style="padding: 10px 8px; text-align: center; vertical-align: middle; border: 1px solid #cbd5e1; word-break: keep-all; overflow-wrap: break-word;">
            ${renderOwnerCellHtml(owner.team, owner.person, task.teamId)}
          </td>
          <td style="padding: 10px 12px; text-align: left; vertical-align: middle; font-size: 12.5px; font-weight: 700; color: #0f172a; border: 1px solid #cbd5e1; line-height: 1.5; word-break: keep-all; overflow-wrap: break-word;">
            ${focusMark}${escapeHtml(task.title)}
          </td>
          <td style="padding: 10px 12px; text-align: left; vertical-align: middle; font-size: 12px; color: #334155; border: 1px solid #cbd5e1; line-height: 1.6; white-space: pre-line; word-break: keep-all; overflow-wrap: break-word;">
            ${escapeHtml(detailText)}
          </td>
          <td style="padding: 10px 8px; text-align: center; vertical-align: middle; font-size: 11.5px; color: #334155; border: 1px solid #cbd5e1; font-variant-numeric: tabular-nums; line-height: 1.4; word-break: keep-all;">
            ${datePart ? `<div style="font-weight: 600; color: #0f172a; white-space: nowrap;">${escapeHtml(datePart)}</div>` : ''}
            ${timePart ? `<div style="font-size: 11px; color: #475569; margin-top: 2px; white-space: nowrap;">${escapeHtml(timePart)}</div>` : ''}
            ${locationStr}
          </td>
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

  const highlightsHtml =
    draft.keyHighlights.length > 0
      ? `<ul style="margin: 10px 0 0 0; padding-left: 18px; color: #1e293b; font-size: 13px; line-height: 1.75; word-break: keep-all; overflow-wrap: break-word;">
          ${draft.keyHighlights
            .map(
              (h) =>
                `<li style="margin-bottom: 4px; word-break: keep-all;">${escapeHtml(h)}</li>`
            )
            .join('')}
        </ul>`
      : '';

  const teamRowsHtml =
    draft.teamSummaries.length > 0
      ? draft.teamSummaries
          .map(
            (ts, idx) => `
          <tr style="background-color: ${idx % 2 === 1 ? '#f8fafc' : '#ffffff'};">
            <td style="padding: 10px 10px; text-align: center; vertical-align: middle; font-size: 12px; font-weight: 700; color: ${getTeamColor(undefined, ts.team)}; border: 1px solid #cbd5e1; width: 16%; word-break: keep-all; white-space: nowrap;">
              ${escapeHtml(ts.team)}
            </td>
            <td style="padding: 10px 10px; text-align: center; vertical-align: middle; font-size: 12px; color: #334155; border: 1px solid #cbd5e1; width: 18%; font-variant-numeric: tabular-nums; white-space: nowrap;">
              완료 <strong style="color: #047857;">${ts.completedCount}</strong> <span style="color: #94a3b8;">/</span> 진행 <strong style="color: #1d4ed8;">${ts.inProgressCount}</strong>
            </td>
            <td style="padding: 10px 12px; text-align: left; vertical-align: middle; font-size: 12.5px; color: #334155; border: 1px solid #cbd5e1; line-height: 1.6; word-break: keep-all; overflow-wrap: break-word;">
              ${escapeHtml(ts.summary)}
            </td>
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
                <td style="padding: 10px 8px; text-align: center; vertical-align: middle; border: 1px solid #cbd5e1; width: 10%; white-space: nowrap;">
                  <span style="display: inline-block; padding: 2px 8px; font-size: 11px; font-weight: 700; color: ${pColor}; background-color: ${pBg}; border-radius: 3px; white-space: nowrap;">${escapeHtml(fu.priority)}</span>
                </td>
                <td style="padding: 10px 8px; text-align: center; vertical-align: middle; border: 1px solid #cbd5e1; width: 16%; word-break: keep-all; overflow-wrap: break-word;">
                  ${renderOwnerCellHtml(owner.team, owner.person)}
                </td>
                <td style="padding: 10px 12px; text-align: left; vertical-align: middle; font-size: 12.5px; font-weight: 700; color: #0f172a; border: 1px solid #cbd5e1; width: 27%; line-height: 1.5; word-break: keep-all; overflow-wrap: break-word;">
                  ${escapeHtml(fu.item)}
                </td>
                <td style="padding: 10px 12px; text-align: left; vertical-align: middle; font-size: 12px; color: #334155; border: 1px solid #cbd5e1; line-height: 1.6; word-break: keep-all; overflow-wrap: break-word;">
                  ${escapeHtml(fu.action)}
                </td>
              </tr>
            `;
          })
          .join('')
      : `
        <tr>
          <td colspan="4" style="padding: 18px 16px; text-align: center; vertical-align: middle; color: #64748b; font-size: 12.5px; border: 1px solid #cbd5e1; background-color: #f8fafc; word-break: keep-all;">
            특이 리스크 또는 긴급 협조 요청 사항 없음 (정상 추진 중)
          </td>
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
            <h1 style="font-family: ${fontBold}; font-size: 21px; font-weight: 800; color: #0a2540; margin: 0 0 7px 0; line-height: 1.35; letter-spacing: -0.4px; word-break: keep-all;">
              ${escapeHtml(draft.reportTitle)}
            </h1>
            <div style="font-size: 12.5px; color: #475569; line-height: 1.5; word-break: keep-all;">
              ${escapeHtml(reportBadge)} &nbsp;|&nbsp; 대상 기간: <strong style="color: #0f172a; font-variant-numeric: tabular-nums;">${escapeHtml(draft.periodLabel)}</strong>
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
          <td style="width: 36%; padding: 8px 12px; color: #0f172a; text-align: left; vertical-align: middle; border: 1px solid #cbd5e1; font-variant-numeric: tabular-nums; word-break: keep-all;">${escapeHtml(draft.docNumber)}</td>
          <td style="width: 14%; padding: 8px 10px; background-color: #f1f5f9; font-weight: 700; color: #334155; text-align: center; vertical-align: middle; border: 1px solid #cbd5e1; white-space: nowrap;">작성일시</td>
          <td style="width: 36%; padding: 8px 12px; color: #0f172a; text-align: left; vertical-align: middle; border: 1px solid #cbd5e1; font-variant-numeric: tabular-nums; word-break: keep-all;">${escapeHtml(draft.generatedAt)}</td>
        </tr>
        <tr>
          <td style="padding: 8px 10px; background-color: #f1f5f9; font-weight: 700; color: #334155; text-align: center; vertical-align: middle; border: 1px solid #cbd5e1; white-space: nowrap;">보고범위</td>
          <td style="padding: 8px 12px; color: #0f172a; text-align: left; vertical-align: middle; border: 1px solid #cbd5e1; word-break: keep-all;">${escapeHtml(draft.scopeLabel)}</td>
          <td style="padding: 8px 10px; background-color: #f1f5f9; font-weight: 700; color: #334155; text-align: center; vertical-align: middle; border: 1px solid #cbd5e1; white-space: nowrap;">작성자</td>
          <td style="padding: 8px 12px; color: #0f172a; text-align: left; vertical-align: middle; border: 1px solid #cbd5e1; word-break: keep-all;">${escapeHtml(draft.departmentName)} ${escapeHtml(draft.authorName)}</td>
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
          <p style="margin: 0; font-size: 13.5px; color: #0f172a; line-height: 1.7; font-weight: 500; word-break: keep-all; overflow-wrap: break-word;">
            ${escapeHtml(draft.executiveSummary)}
          </p>
          ${highlightsHtml}
        </div>
      </div>

      <!-- Section 2: Completed Tasks -->
      <div style="margin-bottom: 24px;">
        <div style="font-family: ${fontBold}; font-size: 14px; font-weight: 700; color: #0a2540; padding-bottom: 6px; border-bottom: 2px solid #0a2540; margin-bottom: 8px; word-break: keep-all;">
          2. 완료 업무 실적 (${draft.completedTasks.length}건)
        </div>
        ${
          draft.completedOverview
            ? `<p style="margin: 0 0 10px 0; font-size: 12.5px; color: #334155; line-height: 1.65; text-align: left; word-break: keep-all;">${escapeHtml(draft.completedOverview)}</p>`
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
          draft.inProgressOverview
            ? `<p style="margin: 0 0 10px 0; font-size: 12.5px; color: #334155; line-height: 1.65; text-align: left; word-break: keep-all;">${escapeHtml(draft.inProgressOverview)}</p>`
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
        draft.closingNote
          ? `
        <div style="margin-top: 20px; padding: 13px 16px; background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 4px; font-size: 12.5px; color: #334155; line-height: 1.65; text-align: left; word-break: keep-all; overflow-wrap: break-word;">
          <strong style="color: #0a2540;">[종합 의견]</strong> ${escapeHtml(draft.closingNote)}
        </div>
      `
          : ''
      }

      ${ctaHtml}

      <!-- Official Footer -->
      <table style="width: 100%; border-collapse: collapse; margin-top: 24px; border-top: 1px solid #cbd5e1;">
        <tr>
          <td style="padding-top: 10px; font-size: 11px; color: #64748b; text-align: left; vertical-align: middle; word-break: keep-all;">
            본 보고서는 HD현대삼호 동반성장부 통합 업무 워크스페이스에서 작성되었습니다.
          </td>
          <td style="padding-top: 10px; font-size: 11px; color: #64748b; text-align: right; vertical-align: middle; font-variant-numeric: tabular-nums; white-space: nowrap;">
            ${escapeHtml(draft.docNumber)}
          </td>
        </tr>
      </table>
    </div>
  `;

  if (forPrint) {
    return `<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(draft.reportTitle)}</title>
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

export function buildExecutiveReportPlainText(draft: AIReportDraft): string {
  const lines: string[] = [];
  lines.push(`============================================================`);
  lines.push(`[HD현대삼호 ${draft.departmentName}] ${draft.reportTitle}`);
  lines.push(`문서번호: ${draft.docNumber} | 대상기간: ${draft.periodLabel}`);
  lines.push(`보고범위: ${draft.scopeLabel} | 작성자: ${draft.authorName} | 작성일시: ${draft.generatedAt}`);
  lines.push(`============================================================`);
  lines.push(
    `■ 업무 현황 요약: 전체 ${draft.metrics.total}건 (완료 ${draft.metrics.completed}건 · 진행 중 ${draft.metrics.inProgress}건 · 완료율 ${draft.metrics.completionRate}% · 핵심 ${draft.metrics.focus}건)`
  );
  lines.push('');
  lines.push(`1. 종합 요약`);
  lines.push(draft.executiveSummary);
  for (const h of draft.keyHighlights) {
    lines.push(`  - ${h}`);
  }
  lines.push('');
  lines.push(`2. 완료 업무 실적 (${draft.completedTasks.length}건)`);
  if (draft.completedOverview) lines.push(`  ${draft.completedOverview}`);
  if (draft.completedTasks.length === 0) {
    lines.push('  - 해당 기간 완료 업무 없음');
  } else {
    for (const t of draft.completedTasks) {
      const detail = t.aiSummary || t.description || '-';
      lines.push(
        `  - [${t.teamName}] ${t.title} (담당: ${t.assignee || '-'}, ${formatTaskSchedule(t)})`
      );
      if (detail !== '-') lines.push(`    · ${detail}`);
    }
  }
  lines.push('');
  lines.push(`3. 진행 중인 업무 현황 (${draft.inProgressTasks.length}건)`);
  if (draft.inProgressOverview) lines.push(`  ${draft.inProgressOverview}`);
  if (draft.inProgressTasks.length === 0) {
    lines.push('  - 진행 중인 업무 없음');
  } else {
    for (const t of draft.inProgressTasks) {
      const detail = t.aiSummary || t.description || '-';
      lines.push(
        `  - [${t.teamName}] ${t.title} (담당: ${t.assignee || '-'}, ${formatTaskSchedule(t)})`
      );
      if (detail !== '-') lines.push(`    · ${detail}`);
    }
  }

  if (draft.teamSummaries.length > 0) {
    lines.push('');
    lines.push(`4. 파트별 추진 현황`);
    for (const ts of draft.teamSummaries) {
      lines.push(
        `  - ${ts.team} (완료 ${ts.completedCount} / 진행 ${ts.inProgressCount}): ${ts.summary}`
      );
    }
  }

  lines.push('');
  lines.push(`5. 주요 이슈 · 협조 요청 및 향후 추진 계획`);
  if (draft.followUps.length === 0) {
    lines.push('  - 특이 이슈 없음 (정상 추진 중)');
  } else {
    for (const fu of draft.followUps) {
      lines.push(`  - [${fu.priority}] ${fu.item} (${fu.owner || '-'}): ${fu.action}`);
    }
  }

  if (draft.upcomingTasks.length > 0) {
    lines.push('');
    lines.push(`6. 예정 및 익일 주요 일정 (${draft.upcomingTasks.length}건)`);
    for (const t of draft.upcomingTasks) {
      lines.push(
        `  - [${t.teamName}] ${t.title} (담당: ${t.assignee || '-'}, ${formatTaskSchedule(t)})`
      );
    }
  }

  if (draft.closingNote) {
    lines.push('');
    lines.push(`[종합 의견] ${draft.closingNote}`);
  }
  return lines.join('\n');
}
