// ============================================================
// data.js — 주민 명부 · 장부(출입표 · 택배장부)의 기본 기록
//
// ▶ 오늘 밤: 11-30 22:00 ~ 12-01 01:00
// ▶ 출입표 열: 출입시간 · 위치 · 빛감지 · 소리 · 호수 · 동물
//   - 위치: "1F 정문(들어옴)" "1F 정문(나감)" "1F 로비" "B1 택배실" "2F 복도" … "5F 복도"
//   - 빛감지: Off / On / 강함,  소리: 0~10
//   택배장부 열: 배달도착날짜 · 배달주문날짜 · 제품 · 호수 · 동물
// ▶ 여기 있는 건 "사건과 상관없는 기본 기록". 사건 단서 기록은 events.js 에 있고,
//   사건이 뜨는 순간 사건 시각 기준(예: 15분 전)으로 장부에 붙는다 (Ledger.addEventRows).
// ▶ 열 이름은 고급 모드에서 그대로 입력하므로 공백 없이 지었다.
// ============================================================

const NIGHT_DATE = "11-30";                    // 근무 날짜 (자정이 지나면 12-01)

const ENTRY_COLUMNS    = ["출입시간", "위치", "빛감지", "소리", "호수", "동물"];
const DELIVERY_COLUMNS = ["배달도착날짜", "배달주문날짜", "제품", "호수", "동물"];

// ---------- 주민 명부 (10마리, 2층 · 3층) ----------
const RESIDENTS = [
  { key: "밤톨", room: "201", animal: "햄스터" },
  { key: "콩이", room: "201", animal: "햄스터" },
  { key: "하양", room: "202", animal: "토끼" },
  { key: "코코", room: "203", animal: "게코도마뱀" },   // 야행성
  { key: "나비", room: "204", animal: "고양이" },
  { key: "뚝이", room: "205", animal: "오소리" },
  { key: "루돌", room: "301", animal: "사슴" },
  { key: "가시", room: "302", animal: "고슴도치" },
  { key: "메메", room: "303", animal: "염소" },
  { key: "바라", room: "304", animal: "카피바라" },
  // 305호는 빈집
];

// ---------- 기본 출입 기록 ----------
// who: 주민 key. [시각, 위치, 빛감지, 소리, who]
const ENTRY_BASE = [
  ["11-27 08:10", "1F 정문(나감)",   "Off", 3, "루돌"],
  ["11-27 19:30", "1F 정문(들어옴)", "Off", 3, "루돌"],
  ["11-27 21:00", "1F 정문(들어옴)", "Off", 2, "밤톨"],
  ["11-27 21:02", "1F 정문(들어옴)", "Off", 2, "콩이"],
  ["11-28 07:50", "1F 정문(나감)",   "Off", 2, "바라"],
  ["11-28 18:30", "1F 정문(들어옴)", "Off", 2, "바라"],
  ["11-28 19:20", "B1 택배실",       "On",  2, "하양"],
  ["11-28 22:00", "2F 복도",         "Off", 1, "코코"],
  ["11-28 22:40", "4F 복도",         "On",  3, "뚝이"],
  ["11-29 09:15", "5F 복도",         "On",  2, "메메"],
  ["11-29 13:00", "1F 정문(나감)",   "Off", 2, "가시"],
  ["11-29 17:40", "1F 정문(들어옴)", "Off", 2, "가시"],
  ["11-29 18:05", "B1 택배실",       "On",  3, "메메"],
  ["11-29 20:40", "B1 택배실",       "On",  2, "나비"],
  ["11-29 21:10", "3F 복도",         "Off", 2, "루돌"],
  ["11-29 22:00", "2F 복도",         "Off", 1, "코코"],
  ["11-29 22:30", "1F 로비",         "On",  2, "바라"],
  ["11-30 07:30", "1F 정문(나감)",   "Off", 3, "하양"],
  ["11-30 08:00", "1F 정문(나감)",   "Off", 2, "나비"],
  ["11-30 09:20", "1F 정문(나감)",   "Off", 2, "메메"],
  ["11-30 12:20", "1F 정문(나감)",   "Off", 4, "뚝이"],
  ["11-30 16:50", "1F 정문(들어옴)", "Off", 2, "메메"],
  ["11-30 17:45", "1F 정문(들어옴)", "Off", 2, "하양"],
  ["11-30 18:10", "1F 정문(들어옴)", "Off", 3, "뚝이"],
  ["11-30 19:00", "1F 정문(들어옴)", "Off", 2, "나비"],
  ["11-30 19:40", "3F 복도",         "Off", 2, "메메"],
  ["11-30 20:30", "1F 로비",         "On",  1, "바라"],
  ["11-30 21:00", "2F 복도",         "Off", 1, "코코"],
  ["11-30 21:30", "5F 복도",         "On",  2, "하양"],
];

// ---------- 기본 택배 기록 ----------
// [도착 시각(없으면 null), 주문 날짜, 제품, who]
const DELIVERY_BASE = [
  ["11-27 10:00", "11-25", "톱밥 깔개", "밤톨"],
  ["11-27 14:30", "11-26", "건초 한 포대", "메메"],
  ["11-27 16:00", "11-24", "스크래처 패드", "나비"],
  ["11-28 09:40", "11-26", "귀뚜라미 간식", "코코"],
  ["11-28 11:00", "11-27", "상추 박스", "하양"],
  ["11-28 15:20", "11-26", "지렁이 간식", "뚝이"],
  ["11-28 17:00", "11-27", "수박 한 통", "바라"],
  ["11-29 09:30", "11-27", "사과 말랭이", "가시"],
  ["11-29 10:10", "11-28", "해바라기씨 한 봉지", "콩이"],
  ["11-29 13:45", "11-27", "뿔 손질 키트", "루돌"],
  ["11-29 16:00", "11-28", "야광 페인트", "가시"],
  ["11-29 18:30", "11-28", "캣닢 쿠션", "나비"],
  ["11-30 09:00", "11-28", "건초 한 포대", "메메"],
  ["11-30 10:30", "11-29", "상추 박스", "하양"],
  ["11-30 11:15", "11-28", "도토리 묵", "뚝이"],
  ["11-30 13:00", "11-29", "오렌지 한 상자", "바라"],
  ["11-30 15:40", "11-29", "귀뚜라미 간식", "코코"],
  ["11-30 16:20", "11-28", "운동용 머리띠", "뚝이"],
  ["11-30 20:10", "11-28", "종이뭉치", "메메"],
  ["11-30 20:10", "11-29", "종이뭉치", "메메"],
  [null,          "11-27", "땅콩버터", "뚝이"],    // 주문만 있고 아직 도착 기록이 없다
];

// ---------- 강좌 안내 (정산서) ----------
const COURSE = { name: "데이터 과학의 EDA와 시각화", url: "https://www.kmooc.kr/view/course/detail/19993", blurb: "장부를 필터링해 본 이 분석을, 이제 직접 코드로 써 보세요. 파이썬을 처음 접해도 괜찮아요." };

// ---------- 장부(표) 만들기 · 사건 기록 붙이기 ----------
// 행의 숨은 칸: id, who(주민 key — 책 페이지를 나눌 때 쓴다)
const Ledger = (() => {
  const residentOf = (who) => RESIDENTS.find((x) => x.key === who) || null;
  let seq = 0;

  function entryRow(time, place, light, sound, who, room, animal) {
    const r = residentOf(who);
    return { id: "E" + ++seq, who: r ? who : null, 출입시간: time, 위치: place, 빛감지: light, 소리: sound,
      호수: r ? r.room : room ?? null, 동물: r ? r.animal : animal ?? null };
  }
  function deliveryRow(arrive, order, item, who, room, animal) {
    const r = residentOf(who);
    return { id: "D" + ++seq, who: r ? who : null, 배달도착날짜: arrive, 배달주문날짜: order, 제품: item,
      호수: r ? r.room : room ?? null, 동물: r ? r.animal : animal ?? null };
  }

  const byKey = (k) => (a, b) => {
    const x = a[k], y = b[k];
    if (x === y) return a.id < b.id ? -1 : 1;
    if (x === null || x === undefined) return 1;           // 날짜가 빈 줄은 맨 뒤
    if (y === null || y === undefined) return -1;
    return x < y ? -1 : 1;
  };

  // 게임 분(0 = 22:00) → "11-30 22:15" / "12-01 00:20"
  function stamp(min) {
    const total = 22 * 60 + Math.floor(min);
    const day = total >= 24 * 60 ? "12-01" : NIGHT_DATE;
    const t = ((total % (24 * 60)) + 24 * 60) % (24 * 60);
    return `${day} ${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
  }

  const TABLES = [
    { key: "entry",    title: "출입표",   varName: "df_entry",    columns: ENTRY_COLUMNS,    rows: [] },
    { key: "delivery", title: "택배장부", varName: "df_delivery", columns: DELIVERY_COLUMNS, rows: [] },
  ];

  function reset() {
    seq = 0;
    TABLES[0].rows.length = 0;
    TABLES[1].rows.length = 0;
    ENTRY_BASE.forEach(([t, p, l, s, w]) => TABLES[0].rows.push(entryRow(t, p, l, s, w)));
    DELIVERY_BASE.forEach(([a, o, i, w]) => TABLES[1].rows.push(deliveryRow(a, o, i, w)));
    sort();
  }
  function sort() {
    TABLES[0].rows.sort(byKey("출입시간"));
    TABLES[1].rows.sort(byKey("배달도착날짜"));
  }

  // 사건이 뜬 순간(min)에 그 사건의 단서 기록을 붙인다. dt = 사건 기준 몇 분 전(음수)
  function addEventRows(ev, min) {
    (ev.entry || []).forEach((e) => TABLES[0].rows.push(entryRow(stamp(min + e.dt), e.위치, e.빛감지, e.소리, e.who, e.호수, e.동물)));
    (ev.delivery || []).forEach((d) => TABLES[1].rows.push(deliveryRow(
      d.dt === undefined ? d.도착 ?? null : stamp(min + d.dt), d.주문, d.제품, d.who, d.호수, d.동물)));
    sort();
  }

  reset();
  return { TABLES, reset, addEventRows, stamp };
})();

const TABLES = Ledger.TABLES;
