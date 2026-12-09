import shipyardPanorama from "../assets/images/shipyard_harbor_panorama_1796805848399.jpg";
import maritimeCanvas from "../assets/images/calendar_maritime_canvas_1796805848255.jpg";
import goliathCraneArt from "../assets/images/game_goliath_crane_1796805849219.jpg";
import weldingEngineeringArt from "../assets/images/game_welding_engineering_1796805849299.jpg";
import seaTrialHarborArt from "../assets/images/game_sea_trial_harbor_1796805849775.jpg";
import propellerLngArt from "../assets/images/game_propeller_lng_ndt_1796805849561.jpg";

export const WORKSPACE_ART = {
  shipyardPanorama,
  maritimeCanvas,
};

export interface GameVisualMeta {
  id: string;
  title: string;
  category: "중장비 & 선체 건조" | "도크 진수 & 시운전 작전";
  badge: string;
  difficulty: "입문" | "보통" | "고급" | "마스터";
  tagline: string;
  image: string;
  alt: string;
  objectPosition: string;
  transformClass: string;
  accentHex: string;
  badgeStyle: string;
  fallbackGradient: string;
}

export const GAME_LIST: GameVisualMeta[] = [
  {
    id: "crane",
    title: "골리앗 크레인 탑재",
    category: "중장비 & 선체 건조",
    badge: "대표작",
    difficulty: "입문",
    tagline: "초대형 골리앗 크레인으로 선체 블록을 흔들림 없이 정밀 적재하라",
    image: goliathCraneArt,
    alt: "석양빛 드라이도크 위 초대형 골리앗 크레인 일러스트",
    objectPosition: "62% 38%",
    transformClass: "scale-105",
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
    tagline: "공중에 매달린 900톤 거대 선체 블록의 무게중심을 제어해 뒤집기",
    image: goliathCraneArt,
    alt: "크레인에 매달린 대형 선체 블록 4B 일러스트",
    objectPosition: "22% 48%",
    transformClass: "scale-[1.45] origin-[22%_48%]",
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
    tagline: "불꽃 튀는 선체 강판 이음새를 흔들림 없는 완벽한 비드로 용접",
    image: weldingEngineeringArt,
    alt: "불꽃을 튀기며 선체 강판을 용접하는 아케이드 일러스트",
    objectPosition: "56% 58%",
    transformClass: "scale-[1.28] origin-[56%_58%]",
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
    tagline: "복잡하게 얽힌 선박 기관실 고압 배관 라인을 누수 없이 완벽 연결",
    image: weldingEngineeringArt,
    alt: "선박 기관실 구리 배관과 압력계 일러스트",
    objectPosition: "18% 68%",
    transformClass: "scale-[1.52] origin-[18%_68%]",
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
    tagline: "추진 축계와 메인 엔진 대형 볼트를 정확한 토크 리듬으로 체결",
    image: weldingEngineeringArt,
    alt: "선박 메인 엔진과 추진 축계 유압 장치 일러스트",
    objectPosition: "44% 26%",
    transformClass: "scale-[1.48] origin-[44%_26%]",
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
    tagline: "기민한 예인선 조종으로 초대형 LNG선을 안전하게 항로로 유도",
    image: seaTrialHarborArt,
    alt: "대형 선박을 예인하는 항만 예인선 일러스트",
    objectPosition: "75% 66%",
    transformClass: "scale-[1.58] origin-[75%_66%]",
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
    tagline: "거친 파도와 장애물을 가르며 신조 LNG선 최고 속도 해상 시운전",
    image: seaTrialHarborArt,
    alt: "푸른 바다 물보라를 가르며 항해하는 LNG 운반선 일러스트",
    objectPosition: "48% 42%",
    transformClass: "scale-110",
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
    tagline: "도크 주수 밸브와 부력 밸런스를 제어해 신조 선박을 무사히 진수",
    image: seaTrialHarborArt,
    alt: "드라이도크 게이트와 안벽 크레인 진수 현장 일러스트",
    objectPosition: "12% 45%",
    transformClass: "scale-[1.52] origin-[12%_45%]",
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
    tagline: "강풍과 조류 속 계류 로프 장력을 조절해 안벽 볼라드에 정확 고정",
    image: seaTrialHarborArt,
    alt: "항만 안벽 계류 볼라드와 로프 작업 일러스트",
    objectPosition: "88% 84%",
    transformClass: "scale-[1.68] origin-[88%_84%]",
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
    tagline: "거대 황동 5엽 프로펠러의 미세 진동과 축심을 0.01mm 단위로 정렬",
    image: propellerLngArt,
    alt: "선미 추진축에 장착된 대형 황동 5엽 프로펠러 일러스트",
    objectPosition: "10% 52%",
    transformClass: "scale-[1.82] origin-left",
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
    tagline: "초저온 LNG 화물창 스테인리스 멤브레인의 미세 결함을 레이저 스캔",
    image: propellerLngArt,
    alt: "LNG 화물창 내부를 레이저 스캔하는 검사 로봇 일러스트",
    objectPosition: "94% 52%",
    transformClass: "scale-[1.82] origin-right",
    accentHex: "#10B981",
    badgeStyle: "bg-emerald-500/25 text-emerald-200 border-emerald-400/40",
    fallbackGradient: "from-emerald-950 via-slate-900 to-slate-950",
  },
];

export const GAME_VISUAL_MAP: Record<string, GameVisualMeta> = Object.fromEntries(
  GAME_LIST.map((game) => [game.id, game])
);
