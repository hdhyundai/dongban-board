import hdSamhoYard from "../assets/images/hd_samho_shipyard_yard_1796858154575.jpg";
import maritimeCanvas from "../assets/images/calendar_maritime_canvas_1796805848255.jpg";
import reportPaperTexture from "../assets/images/report_paper_texture_1796862397432.jpg";
import craneTurnoverSplit from "../assets/images/game_crane_turnover_split_1796858156043.jpg";
import weldingPipeSplit from "../assets/images/game_welding_pipe_split_1796858157604.jpg";
import boltingDockwaterSplit from "../assets/images/game_bolting_dockwater_split_1796858157523.jpg";
import tugboatMooringSplit from "../assets/images/game_tugboat_mooring_split_1796858160501.jpg";
import seaTrialVoyager from "../assets/images/game_sea_trial_voyager_1796858160631.jpg";
import propellerLngSplit from "../assets/images/game_propeller_lng_ndt_1796805849561.jpg";

export const WORKSPACE_ART = {
  shipyardPanorama: hdSamhoYard,
  maritimeCanvas,
  reportPaper: reportPaperTexture,
};

export type ArtworkSplit = "left" | "right" | "full";

export interface GameVisualMeta {
  id: string;
  title: string;
  category: "중장비 & 선체 건조" | "도크 진수 & 시운전 작전";
  badge: string;
  difficulty: "입문" | "보통" | "고급" | "마스터";
  tagline: string;
  image: string;
  alt: string;
  split: ArtworkSplit;
  focalY?: string;
  accentHex: string;
  badgeStyle: string;
  fallbackGradient: string;
}

export function getSplitImgPositionClass(split: ArtworkSplit): string {
  if (split === "left") {
    return "absolute top-0 left-0 w-[206%] h-full max-w-none object-cover";
  }
  if (split === "right") {
    return "absolute top-0 right-0 w-[206%] h-full max-w-none object-cover";
  }
  return "absolute inset-0 w-full h-full object-cover";
}

export function getSplitObjectPosition(
  split: ArtworkSplit,
  focalY = "50%"
): string {
  if (split === "left") return `0% ${focalY}`;
  if (split === "right") return `100% ${focalY}`;
  return `50% ${focalY}`;
}

export const GAME_LIST: GameVisualMeta[] = [
  {
    id: "crane",
    title: "골리앗 크레인 탑재",
    category: "중장비 & 선체 건조",
    badge: "대표작",
    difficulty: "입문",
    tagline: "드라이도크 골리앗 크레인으로 대형 선체 블록을 오차 없이 수직 적재",
    image: craneTurnoverSplit,
    alt: "황혼의 드라이도크에서 대형 선체 블록을 수직 적재하는 골리앗 크레인 일러스트",
    split: "left",
    focalY: "46%",
    accentHex: "#F59E0B",
    badgeStyle: "bg-amber-500/25 text-amber-200 border-amber-400/40",
    fallbackGradient: "from-slate-900 via-amber-950 to-slate-950",
  },
  {
    id: "turnover",
    title: "900T 블록 턴오버",
    category: "중장비 & 선체 건조",
    badge: "물리 연산",
    difficulty: "고급",
    tagline: "트윈 호이스트로 공중에 매달린 900톤 선체 블록을 180° 정밀 회전 반전",
    image: craneTurnoverSplit,
    alt: "트윈 호이스트 와이어에 매달려 180도 회전하는 900톤 선체 블록 일러스트",
    split: "right",
    focalY: "48%",
    accentHex: "#FB923C",
    badgeStyle: "bg-orange-500/25 text-orange-200 border-orange-400/40",
    fallbackGradient: "from-orange-950 via-slate-900 to-slate-950",
  },
  {
    id: "welding",
    title: "용접 마스터: 비드",
    category: "중장비 & 선체 건조",
    badge: "정밀",
    difficulty: "보통",
    tagline: "V-그루브 선체 강판 이음새를 아크 토치 위빙으로 완벽한 용접 비드 형성",
    image: weldingPipeSplit,
    alt: "V-그루브 강판 이음새에 황금빛 용접 비드를 형성하는 아크 용접 일러스트",
    split: "left",
    focalY: "52%",
    accentHex: "#F43F5E",
    badgeStyle: "bg-rose-500/25 text-rose-200 border-rose-400/40",
    fallbackGradient: "from-rose-950 via-slate-900 to-slate-950",
  },
  {
    id: "pipe",
    title: "기관실 복합 배관 CAD",
    category: "중장비 & 선체 건조",
    badge: "신규",
    difficulty: "고급",
    tagline: "해수 펌프에서 열교환기까지 기관실 고압 냉각수 배관망을 누수 없이 연결",
    image: weldingPipeSplit,
    alt: "선박 기관실 해수 펌프와 플랜지 배관·밸브·열교환기 일러스트",
    split: "right",
    focalY: "54%",
    accentHex: "#06B6D4",
    badgeStyle: "bg-cyan-500/25 text-cyan-200 border-cyan-400/40",
    fallbackGradient: "from-cyan-950 via-slate-900 to-slate-950",
  },
  {
    id: "bolting",
    title: "엔진·축계 유압 볼팅",
    category: "중장비 & 선체 건조",
    badge: "쾌속 리듬",
    difficulty: "보통",
    tagline: "대형 엔진 플랜지 육각 스터드 볼트를 전동·유압 토크렌치로 정확 체결",
    image: boltingDockwaterSplit,
    alt: "원형 선박 엔진 플랜지 볼트를 유압 토크렌치로 체결하는 일러스트",
    split: "left",
    focalY: "50%",
    accentHex: "#38BDF8",
    badgeStyle: "bg-sky-500/25 text-sky-200 border-sky-400/40",
    fallbackGradient: "from-sky-950 via-slate-900 to-slate-950",
  },
  {
    id: "tugboat",
    title: "영암호 예인선 파일럿",
    category: "도크 진수 & 시운전 작전",
    badge: "조종술",
    difficulty: "보통",
    tagline: "선수·선미 예인선과 예인 로프를 조종해 초대형 선박을 도크 안벽으로 유도",
    image: tugboatMooringSplit,
    alt: "주황색·하늘색 예인선들이 예인 로프로 대형 선박을 도크로 인도하는 일러스트",
    split: "left",
    focalY: "52%",
    accentHex: "#0EA5E9",
    badgeStyle: "bg-sky-500/25 text-sky-200 border-sky-400/40",
    fallbackGradient: "from-sky-950 via-blue-950 to-slate-950",
  },
  {
    id: "voyager",
    title: "영암만 Sea Trial 시운전",
    category: "도크 진수 & 시운전 작전",
    badge: "쾌속",
    difficulty: "입문",
    tagline: "에코 터보 실드를 가동해 표류 컨테이너·암초를 피해 속도 게이트를 돌파",
    image: seaTrialVoyager,
    alt: "시안 실드를 두르고 해상 장애물을 피해 녹색 속도 게이트로 질주하는 시운전 선박 일러스트",
    split: "full",
    focalY: "48%",
    accentHex: "#6366F1",
    badgeStyle: "bg-indigo-500/25 text-indigo-200 border-indigo-400/40",
    fallbackGradient: "from-indigo-950 via-blue-950 to-slate-950",
  },
  {
    id: "dockwater",
    title: "드라이도크 안전 진수식",
    category: "도크 진수 & 시운전 작전",
    badge: "부력 수위",
    difficulty: "고급",
    tagline: "좌우 도크 주수 밸브로 해수 유입을 조절해 선체 수평을 유지하며 안전 진수",
    image: boltingDockwaterSplit,
    alt: "드라이도크 좌우 수문에서 해수가 유입되며 신조 선박이 부상하는 진수식 단면 일러스트",
    split: "right",
    focalY: "52%",
    accentHex: "#14B8A6",
    badgeStyle: "bg-teal-500/25 text-teal-200 border-teal-400/40",
    fallbackGradient: "from-teal-950 via-slate-900 to-slate-950",
  },
  {
    id: "mooring",
    title: "안벽 계류 윈치 & 볼라드",
    category: "도크 진수 & 시운전 작전",
    badge: "신규",
    difficulty: "보통",
    tagline: "요코하마 방충재 안벽에 4포인트 계류 윈치 로프 장력을 조절해 선박 고정",
    image: tugboatMooringSplit,
    alt: "요코하마 방충재와 안벽 볼라드에 계류 로프로 대형 컨테이너선을 고정하는 일러스트",
    split: "right",
    focalY: "50%",
    accentHex: "#3B82F6",
    badgeStyle: "bg-blue-500/25 text-blue-200 border-blue-400/40",
    fallbackGradient: "from-blue-950 via-slate-900 to-slate-950",
  },
  {
    id: "propeller",
    title: "황동 프로펠러 얼라인먼트",
    category: "도크 진수 & 시운전 작전",
    badge: "정밀",
    difficulty: "마스터",
    tagline: "대형 황동 5엽 프로펠러의 공진 파동과 회전 축심을 0.01mm 단위로 정렬",
    image: propellerLngSplit,
    alt: "선미 추진축에 장착된 대형 황동 5엽 프로펠러 일러스트",
    split: "left",
    focalY: "52%",
    accentHex: "#EAB308",
    badgeStyle: "bg-yellow-500/25 text-yellow-200 border-yellow-400/40",
    fallbackGradient: "from-amber-950 via-slate-900 to-slate-950",
  },
  {
    id: "lnginspect",
    title: "LNG 멤브레인 레이저 검사",
    category: "도크 진수 & 시운전 작전",
    badge: "초정밀 NDT",
    difficulty: "마스터",
    tagline: "영하 163°C 초저온 LNG 화물창 스테인리스 멤브레인의 미세 결함을 레이저 스캔",
    image: propellerLngSplit,
    alt: "초저온 LNG 화물창 스테인리스 주름 멤브레인을 레이저 스캔하는 일러스트",
    split: "right",
    focalY: "52%",
    accentHex: "#10B981",
    badgeStyle: "bg-emerald-500/25 text-emerald-200 border-emerald-400/40",
    fallbackGradient: "from-emerald-950 via-slate-900 to-slate-950",
  },
];

export const GAME_VISUAL_MAP: Record<string, GameVisualMeta> = Object.fromEntries(
  GAME_LIST.map((game) => [game.id, game])
);
