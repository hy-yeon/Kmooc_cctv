// ============================================================
// tutorial.js — 튜토리얼 (연습용 데이터 · 단계별 설명 · 화면 어둡게 하기)
//
// ▶ 본 게임 데이터(data.js · events.js)와 완전히 따로다. 여기의 주민 · 기록 · 사건은 튜토리얼에서만 쓴다.
// ▶ 설명을 바꾸려면 STEPS 의 title / text 만 고치면 된다.
//   at    : 밝게 비출 곳 (CSS 선택자, 또는 요소를 돌려주는 함수). 없으면 화면 가운데에 설명만
//   until : 있으면 플레이어가 직접 눌러야 하는 단계. 참이 되면 다음으로 넘어간다. 없으면 "다음" 버튼
//   hint  : 직접 누르는 단계의 오른쪽 아래 안내 (없으면 "밝은 곳을 눌러요")
//   run   : 단계가 시작될 때 한 번 할 일
// ============================================================
const Tutorial = (() => {
  // ---------- 튜토리얼만의 데이터 ----------
  const DATA = {
    residents: [
      { key: "보리", room: "201", animal: "토끼" },
      { key: "별이", room: "202", animal: "고양이" },
      { key: "따끔", room: "301", animal: "고슴도치" },
      { key: "두부", room: "302", animal: "펭귄" },
    ],
    entry: [
      ["11-30 18:10", "1F 정문(들어옴)", "On", 2, "보리"],
      ["11-30 18:40", "1F 정문(들어옴)", "On", 3, "별이"],
      ["11-30 19:05", "B1 택배실", "On", 2, "보리"],
      ["11-30 19:30", "1F 정문(들어옴)", "On", 2, "따끔"],
      ["11-30 20:15", "1F 정문(들어옴)", "On", 3, "두부"],
      ["11-30 20:50", "2F 복도", "Off", 1, "별이"],
      ["11-30 21:20", "3F 복도", "On", 2, "두부"],
    ],
  };
  const GLOW = {
    id: "T1", start: "cctv", cam: "4F", title: "연습 · 4층 CCTV 이상 감지", ledger: "출입표", answer: "broadcast",
    desc: "고슴도치가 이상할 만큼 밝게 빛나며 4층을 걸어가고 있다.",
    entry: [{ dt: -5, 위치: "4F 복도", 빛감지: "강함", 소리: 2, who: "따끔" }],
  };
  const STRANGER = {
    id: "T2", start: "phone", cam: "3F", title: "연습 · 3층 낯선 동물 민원", ledger: "출입표", answer: "report",
    call: { who: "두부", animal: "펭귄", room: "302", text: "302호 두부예요. 3층 복도에 처음 보는 코알라가 서성이고 있어요. 우리 아파트 주민이 맞나요?" },
    entry: [{ dt: -3, 위치: "3F 복도", 빛감지: "Off", 소리: 2, 호수: null, 동물: null }],
  };

  // ---------- 단계 ----------
  const q = (s) => document.querySelector(s);
  const has = (s) => () => !!q(s);
  const chip = (name) => [...document.querySelectorAll(".lens-line .pickchip")].find((b) => b.querySelector(".pc-name").textContent === name);
  const picked = (name) => () => { const c = chip(name); return !!c && c.classList.contains("on"); };
  const tab = (id) => [...document.querySelectorAll(".cam-tab")].find((b) => b.textContent === id);

  const STEPS = [
    { title: "튜토리얼에 오신 걸 환영해요!", text: "연습 사건 2건을 직접 처리하면서 게임 방법을 배워요.\n시간이 멈춰 있고 실패도 없으니 천천히 따라 하세요." },
    { at: ".clock-box", title: "시계", text: `근무는 밤 22:00부터 새벽 01:00까지예요.\n본 게임에서는 실제 4초가 게임 속 1분이에요.` },
    { at: ".meter.safety", title: "안전도", text: `아파트가 얼마나 안전한지 보여 줘요. 01:00에 ${CFG.SAFE_GOAL} 이상이면 성공, 0이 되면 바로 실패예요.\n가만히 있어도 ${CFG.SAFE_EVERY}분마다 ${CFG.SAFE_DECAY}씩 줄어요.` },
    { at: ".meter.fatigue", title: "피로도", text: `${CFG.FAT_EVERY}분마다 ${CFG.FAT_STEP}씩 쌓여요. ${CFG.BLUR_AT}을 넘으면 CCTV가 흐려지고, 100이 되면 바로 실패예요.` },
    { at: "#btn-mute", title: "소리", text: "배경 음악과 효과음을 켜고 꺼요." },
    { at: "#btn-tutorial", title: "튜토리얼 버튼", text: "근무하다가 방법이 헷갈리면 누르세요. 하던 근무는 멈춰 두었다가 그대로 이어서 할 수 있어요." },
    { at: "#view", title: "CCTV 화면", text: "아파트 각 층을 보여 줘요. 이상한 일이 생겨도 알림이 없으니, 화면을 바꿔 가며 직접 찾아야 해요." },
    { at: ".cam-btns", run: () => spawn(GLOW, 0), title: "카메라 바꾸기", text: "층 버튼이나 ◀ ▶ 를 눌러 다른 층을 봐요. 키보드 방향키 ← → 로도 바꿀 수 있어요." },
    { at: () => tab("4F"), until: () => G.cam === "4F", title: "4층을 보세요", text: "밝게 표시된 4F 버튼을 눌러 보세요." },
    { at: "#view", until: has(".case-win"), hint: "고슴도치를 눌러요", title: "이상한 것을 누르세요", text: "고슴도치가 이상하게 빛나요! 고슴도치를 눌러 보세요.\n안 보이면 다시 나타날 때까지 잠깐 기다리세요." },
    { at: ".case-situation", title: "사건 처리 창", text: "이상한 것을 찾으면 이 창이 열려요. 여기에는 무슨 일이 있는지 나와요." },
    { at: ".case-left", title: "남은 시간", text: `사건은 ${CFG.LIMIT}분 안에 처리해야 해요. 놓치면 안전도가 ${-CFG.MISS} 줄어요.` },
    { at: ".case-book.entry", until: has(".book-window .lens-line"), title: "출입표 열기", text: "이제 근거를 찾을 차례예요. \"출입표 열기\"를 누르세요." },
    { at: ".book-spread", title: "출입표", text: "주민마다 한 페이지씩 있어요. 포스트잇 한 장이 기록 하나이고, 시간 · 위치 · 빛감지 · 소리가 적혀 있어요." },
    { at: ".book-bar", title: "페이지 넘기기", text: "◀ ▶ 로 페이지를 넘기고, \"필터링 지우기\"로 고른 조건을 지워요.\n맨 뒤의 NaN 페이지에는 누구인지 모르는 기록이 모여 있어요." },
    { at: ".lens-tabs", title: "필터링 버튼", text: "보고 싶은 기록만 골라 보는 방법이에요.\n· 같은 / 다른 내용: 값이 같거나 다른 기록\n· 보다 큰 / 작은 내용: 숫자를 비교\n· 묶어서 세기: 종류별로 몇 개인지 세고 그래프로 보기" },
    { at: () => chip("빛감지"), until: picked("빛감지"), title: "무엇으로 찾을까요?", text: "고슴도치가 너무 밝았으니 빛감지 기록을 확인해요. \"빛감지\"를 누르세요." },
    { at: () => chip("강함"), until: picked("강함"), title: "어떤 값을 찾을까요?", text: "빛감지는 보통 Off나 On이에요. 수상한 값인 \"강함\"을 누르세요." },
    { at: ".postit:not(.dim)", title: "근거를 찾았어요!", text: "조건에 맞는 기록만 밝게 남았어요. 고슴도치 따끔이 4F 복도를 지날 때 빛감지가 \"강함\"이었네요." },
    { at: ".book-window .modal-close", until: has(".case-win"), title: "출입표 닫기", text: "근거를 찾았으니 \"닫기\"를 누르세요." },
    { at: () => q(".case-win .case-step:last-child button"), until: has(".rules-win"), title: "수칙 확인하기", text: "어떤 행동을 해야 할까요? \"수칙 다시 읽기\"를 누르세요." },
    { at: ".rules-memo", title: "야간 경비 수칙", text: "사건의 유형마다 해야 할 행동이 정해져 있어요.\n빛감지가 \"강함\"이었으니 4번, 방송을 내보내면 돼요." },
    { at: ".rules-win .primary", until: has(".case-win"), title: "수칙 닫기", text: "\"확인\"을 누르세요." },
    { at: ".case-win .modal-close", until: () => !modal, title: "행동하러 가기", text: "행동은 책상과 벽에 있는 물건으로 해요. 창을 닫으세요." },
    { at: ["#act-record", "#act-broadcast", "#phone", "#act-light", "#act-nothing"], title: "행동 물건 5가지", text: "· 연필: 기록한다\n· 마이크: 방송을 내보낸다\n· 전화기: 신고한다\n· 전등 스위치: 불을 끈다\n· 경비 모자: 아무것도 하지 않는다\n출입표를 필터링한 뒤에만 행동할 수 있어요." },
    { at: "#act-broadcast", until: () => G.done.some((d) => d.def === GLOW), title: "방송하기", text: "빛감지가 \"강함\"이니 마이크를 눌러 방송을 내보내세요." },
    { at: ".meter.safety", title: "잘했어요!", text: `맞는 행동을 하면 안전도가 ${CFG.RIGHT} 올라요. 틀리면 ${-CFG.WRONG} 줄어요.\n정답 해설은 근무가 끝난 뒤에 볼 수 있어요.` },
    { at: "#rules-note", title: "수칙 메모", text: "수칙이 기억나지 않으면 언제든 여기를 눌러 다시 읽어요." },
    { at: "#phone", run: () => { G.min = 8; spawn(STRANGER, 8); renderClock(); }, until: has(".call-win"), title: "전화가 왔어요!", text: "주민이 전화로 사건을 알려 주기도 해요. 울리는 전화기를 눌러 받으세요." },
    { at: ".call-win .primary", until: has(".case-win"), title: "전화 내용 확인", text: "3층에 처음 보는 코알라가 있대요. 다 읽었으면 \"알겠습니다\"를 누르세요." },
    { at: ".case-win .modal-close", until: () => !modal, title: "잠깐 창 닫기", text: "사건 처리 창은 닫아도 사라지지 않아요. \"닫기\"를 눌러 보세요." },
    { at: ".task-card", until: has(".case-win"), title: "업무 게시판", text: "맡은 사건과 남은 시간이 메모로 붙어요. 사건이 여러 개면 처리할 메모를 눌러 골라요.\n메모를 눌러 사건을 다시 여세요." },
    { at: ".case-book.entry", until: has(".book-window .lens-line"), title: "출입표 열기", text: "코알라가 주민인지 확인해 봐요. \"출입표 열기\"를 누르세요." },
    { at: () => chip("동물"), until: picked("동물"), title: "동물로 찾기", text: "이번에는 \"동물\"을 누르세요." },
    { at: ".lens-line .pickchips.val", title: "코알라가 없어요!", text: "출입표에 있는 동물이 모두 나왔는데 코알라는 없네요. 이 아파트 주민이 아니에요." },
    { at: () => chip("비어 있음"), until: picked("비어 있음"), title: "빈 기록 찾기", text: "낯선 동물의 기록은 이름 없이 남아요. \"비어 있음\"을 누르세요." },
    { at: ".postit:not(.dim)", title: "NaN 페이지", text: "누구인지 모르는 기록이 3F 복도에 있어요. NaN은 \"값이 비어 있다\"는 뜻이에요." },
    { at: ".book-window .modal-close", until: has(".case-win"), title: "출입표 닫기", text: "\"닫기\"를 누르세요." },
    { at: ".case-win .modal-close", until: () => !modal, title: "행동하러 가기", text: "출입표에 없는 동물은 \"신고한다\"예요. 창을 닫으세요." },
    { at: "#phone", until: () => G.done.some((d) => d.def === STRANGER), title: "신고하기", text: "전화가 울리지 않을 때 전화기를 누르면 신고예요. 눌러 보세요!" },
    { at: "#mug", title: "커피", text: `피로도를 최대 ${CFG.COFFEE_BASE + CFG.COFFEE_MORE} 낮춰요. 흔들리는 잔의 균형을 잡는 게임이에요.\n한 번 마시면 ${CFG.COFFEE_CD}분 뒤에 다시 마실 수 있어요.` },
    { at: "#nap", title: "쪽잠", text: `근무 중 한 번만, 처리할 사건이 없을 때 00:00까지 잘 수 있어요. 숨은 악령 ${CFG.NAP_GHOSTS}마리를 모두 찾으면 피로도가 0이 돼요.\n하나만 찾으면 -${CFG.NAP_SOME}, 못 찾으면 +${CFG.NAP_BAD}이고, 자는 동안 ${CFG.NAP_MIN}분이 지나요.` },
    { at: "#ramen", title: "컵라면", text: `근무 중 한 번만 먹을 수 있어요. 물을 알맞게 붓고 ${CFG.RAMEN_COOK}분 뒤에 다시 눌러 먹어요.\n물이 맞으면 피로도 -${CFG.RAMEN_GOOD}, 안 맞거나 너무 늦게 먹으면 +${CFG.RAMEN_BAD}이에요.` },
    { title: "튜토리얼 끝!", text: "01:00이 되면 정산서에서 결과와 사건별 정답 해설을 볼 수 있어요.\n이제 진짜 근무를 할 준비가 됐어요!" },
  ];

  // ---------- 진행 ----------
  let step = -1, timer = null, saved = null, ui = null, scrolled = null;

  function targets() {
    const at = STEPS[step].at;
    const list = !at ? [] : typeof at === "function" ? [at()] : [].concat(at).map(q);
    return list.filter((n) => n && n.getClientRects().length);
  }
  const canTouch = (node) => ui.box.contains(node) || (!!STEPS[step].until && targets().some((t) => t.contains(node)));

  // 비춘 곳과 설명 상자 말고는 누를 수 없다
  function guardPointer(e) { if (!canTouch(e.target)) { e.stopImmediatePropagation(); e.preventDefault(); } }
  function guardKey(e) {
    if (e.key === "Tab") {
      const list = [...(STEPS[step].until ? targets() : []), ui.box].flatMap((n) => (n.matches("button") ? [n] : [...n.querySelectorAll("button")]));
      const i = list.indexOf(document.activeElement);
      e.stopImmediatePropagation(); e.preventDefault();
      list[(i + (e.shiftKey ? -1 : 1) + list.length) % list.length].focus();
    } else if (!((e.key === "Enter" || e.key === " ") && canTouch(e.target))) { e.stopImmediatePropagation(); e.preventDefault(); }
  }
  const GUARDS = [["click", guardPointer], ["mousedown", guardPointer], ["pointerdown", guardPointer], ["keydown", guardKey]];

  function build() {
    const NS = "http://www.w3.org/2000/svg";
    const root = mk("div", "tut");
    const svg = document.createElementNS(NS, "svg"); svg.setAttribute("class", "tut-dim"); svg.setAttribute("aria-hidden", "true");
    const dim = document.createElementNS(NS, "path"), ring = document.createElementNS(NS, "path");
    dim.setAttribute("class", "d"); ring.setAttribute("class", "r"); svg.append(dim, ring);
    const box = mk("div", "tut-box"); box.setAttribute("role", "dialog"); box.setAttribute("aria-label", "튜토리얼 설명");
    const no = mk("span", "tut-no"), title = mk("b", "tut-title"), text = mk("p", "tut-text");
    const live = mk("div"); live.setAttribute("aria-live", "polite"); live.append(title, text);
    const foot = mk("div", "tut-foot"), skip = mk("button", "", "건너뛰기 ✕"), next = mk("button", "primary");
    skip.type = next.type = "button"; skip.id = "tut-skip"; box.tabIndex = -1;
    skip.addEventListener("click", stop);
    next.addEventListener("click", () => { Sfx.click(); go(step + 1); });
    foot.append(no, next); box.append(live, foot, skip); root.append(svg, box); document.body.appendChild(root);
    return { root, dim, ring, box, no, title, text, skip, next };
  }

  function go(i) {
    if (i >= STEPS.length) { stop(); return; }
    step = i; scrolled = null;
    const s = STEPS[i], last = i === STEPS.length - 1;
    if (s.run) s.run();
    ui.title.textContent = s.title; ui.text.textContent = s.text;
    ui.no.textContent = `${i + 1} / ${STEPS.length}`;
    ui.next.textContent = !last ? "다음 ▶" : saved ? "하던 근무 이어 하기 ▶" : "근무 시작 ▶";
    ui.next.classList.toggle("hidden", !!s.until); ui.skip.classList.toggle("hidden", last);
    ui.box.classList.toggle("do", !!s.until); ui.box.dataset.hint = s.hint || "밝은 곳을 눌러요";
    frame();
    if (!s.until) ui.next.focus({ preventScroll: true });
  }

  // 0.1초마다: 할 일을 마쳤으면 다음 단계로, 아니면 비추는 자리를 다시 맞춘다 (창이 늦게 뜨거나 화면 크기가 바뀌어도 따라간다)
  function frame() {
    const s = STEPS[step];
    if (s.until && s.until()) { go(step + 1); return; }
    const list = targets(), W = innerWidth, H = innerHeight;
    if (list.length === 1 && scrolled !== list[0]) {
      scrolled = list[0]; scrolled.scrollIntoView({ block: "center", inline: "nearest" });
      if (s.until) (scrolled.matches("button") ? scrolled : ui.box).focus({ preventScroll: true });
    }
    const rects = list.map((n) => n.getBoundingClientRect()).map((r) => {
      const l = Math.max(2, r.left - 6), t = Math.max(2, r.top - 6);
      return { l, t, r: Math.min(W - 2, r.right + 6), b: Math.min(H - 2, r.bottom + 6) };
    }).filter((r) => r.r > r.l && r.b > r.t);
    const holes = rects.map((r) => `M${r.l} ${r.t}H${r.r}V${r.b}H${r.l}Z`).join("");
    ui.dim.setAttribute("d", `M0 0H${W}V${H}H0Z${holes}`); ui.ring.setAttribute("d", holes);
    place(rects, W, H);
  }

  // 설명 상자: 비춘 곳의 아래 → 위 → 오른쪽 → 왼쪽 중 들어가는 곳. 없으면 덜 가리는 화면 끝
  function place(rects, W, H) {
    const w = ui.box.offsetWidth, h = ui.box.offsetHeight, g = 14;
    let x = (W - w) / 2, y = (H - h) / 2;
    if (rects.length === 1) {
      const r = rects[0], cx = (r.l + r.r - w) / 2, cy = (r.t + r.b - h) / 2;
      if (r.b + g + h <= H) { x = cx; y = r.b + g; }
      else if (r.t - g - h >= 0) { x = cx; y = r.t - g - h; }
      else if (r.r + g + w <= W) { x = r.r + g; y = cy; }
      else if (r.l - g - w >= 0) { x = r.l - g - w; y = cy; }
      else y = (r.t + r.b) / 2 > H / 2 ? 8 : H - h - 8;
    }
    ui.box.style.left = Math.max(8, Math.min(W - w - 8, x)) + "px";
    ui.box.style.top = Math.max(8, Math.min(H - h - 8, y)) + "px";
  }

  function clearActors() { G.done.concat(G.active).forEach((e) => CctvView.removeActor(e.def.id)); }
  function quiet() { clearInterval(ringTimer); ringTimer = null; el.phone.classList.remove("ringing"); }
  function redraw(cam) { boardSig = ""; setCam(cam); renderMeters(); renderClock(); }

  function open() {
    if (ui || modal || blackout) return;
    saved = G && G.running && !G.over ? { game: G, ledger: Ledger.save() } : null;      // 하던 근무는 통째로 치워 두었다가 돌려놓는다
    if (G) clearActors();
    quiet();
    G = fresh();
    G.pool = []; G.running = true; G.paused = 1;                                          // 튜토리얼 내내 시계는 멈춰 있다
    Ledger.reset(DATA); Inv.reset();
    redraw("1F");
    ui = build();
    GUARDS.forEach(([t, f]) => window.addEventListener(t, f, true));
    timer = setInterval(frame, 100);
    go(0);
  }

  function stop() {
    if (!ui) return;
    clearInterval(timer); timer = null;
    GUARDS.forEach(([t, f]) => window.removeEventListener(t, f, true));
    ui.root.remove(); ui = null;
    if (modal) { modal.onClose = null; closeModal(); }
    clearActors(); quiet(); Inv.reset();
    if (!saved) { start(); return; }
    G = saved.game; Ledger.load(saved.ledger); saved = null;
    G.active.forEach((e) => { if (e.status !== "ring") CctvView.addActor(e.def.id, e.def.cam); });
    if (G.active.some((e) => e.status === "ring")) startRing();
    G.last = performance.now();
    redraw(G.cam);
    toast("하던 근무로 돌아왔어요.");
  }

  return { open };
})();

$("btn-tutorial").addEventListener("click", () => { Sfx.click(); Tutorial.open(); });
