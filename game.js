// ============================================================
// game.js — 야간 근무 시뮬레이션 엔진
//   시계(실제 4초 = 게임 1분, 22:00 → 01:00) · 사건 발생(15분 또는 30분마다, 겹치지 않게)
//   CCTV 카메라 6대 전환 · 전화 · 업무 게시판 · 사건 처리 창(장부 조사) · 수칙에 맞는 행동(연필 · 마이크 · 전화기 · 전등 스위치 · 가만히 있기)
//   안전도 · 피로도 · 커피 · 컵라면 · 쪽잠 미니게임 · 지지직 · 점프 스케어 · 근무 종료 정산서
// 장부 조사(책 · 필터링 · 고급 모드)는 investigate.js (Inv), CCTV 화면은 scenes.js (CctvView),
// 소리는 sound.js (Sfx), 사건 내용은 events.js, 장부 기록은 data.js 가 맡는다.
// ============================================================

// ---- 설정 -------------------------------------------------
const SPEED = Number(new URLSearchParams(location.search).get("speed")) || 1;   // 시험용: ?speed=10
const CFG = {
  MS_PER_MIN: 4000 / SPEED,     // 실제 4초 = 게임 1분
  END: 180,                     // 22:00 + 180분 = 01:00
  SPAWN_LAST: 150,              // 00:30 뒤에는 새 사건이 없다 (30분 안에 처리할 수 있도록)
  GAPS: [7, 10],                // 다음 사건까지 (무작위)
  LIMIT: 30,                    // 사건 처리 제한 시간(분)
  SAFE_START: 50, SAFE_GOAL: 60, RIGHT: 20, WRONG: -20, MISS: -20, SAFE_DECAY: 1, SAFE_EVERY: 10,   // 안전도: 정답 +20, 오답/놓침 -20, 10분마다 -1
 
  FAT_START: 10, FAT_STEP: 5, FAT_EVERY: 10, FAT_EVENT: 20, BLUR_AT: 70,
  COFFEE_CD: 15, COFFEE_BASE: 5, COFFEE_MORE: 5,    // 커피: 피로도 -5, 안 쏟고 남긴 만큼 최대 -5 더 (다 쏟으면 0)
  CUP_SEC: 8, CUP_SHAKE: 20, CUP_SHAKE_FAT: 0.3,    // 8초 동안 버틴다. 손떨림 = 20 + 피로도 × 0.3
  CUP_FALL: 2.4, CUP_PUSH: 70, CUP_SPILL_AT: 18, CUP_SPILL: 4,   // 넘어지는 힘 · 바로잡는 힘 · 쏟기 시작하는 각도 · 쏟는 빠르기
  RAMEN_GOOD: 15, RAMEN_BAD: 10,                    // 컵라면: 물이 맞으면 피로도 -15, 짜거나 싱겁거나 불으면 +10
  RAMEN_OK: 4, POUR_UP: 22, POUR_MAX: 30,           // 표시선 ±4% 까지 정답. 물줄기가 세지는 빠르기 · 최대 세기(%/초)
  POUR_SEC: 12, POUR_FALL: 0.25, KETTLE: 1.4,       // 12초 안에 붓는다. 물이 떨어지는 데 걸리는 초 · 주전자 물 = 필요한 양의 1.4배
  BOWL_SPEED: 1, BOWL_HALF: 13,                     // 컵이 움직이는 빠르기 · 컵 너비의 절반(화면 너비 %)
  RAMEN_COOK: 3, RAMEN_SOGGY: 10,                   // 3분 뒤 익고, 그 뒤 10분이 지나면 분다
  NAP_MIN: 30, NAP_LAST: 120,   // 쪽잠: 30분 잔다. 00:00 뒤에는 못 잔다 (깨면 SPAWN_LAST 를 넘으므로)
  NAP_SOME: 50,                 // 선잠: 악령을 일부만 찾으면 피로도 -50 (모두 찾으면 0)
  NAP_BAD: 25, NAP_BAD_MAX: 95, // 악몽(하나도 못 찾음): 피로도 +25, 단 95까지만 (악몽만으로 근무가 끝나지 않게)
  NAP_GHOSTS: 2, NAP_SEC: 30, NAP_WRONG_SEC: 3,     // 30초 안에 악령 2마리, 엉뚱한 곳을 누르면 3초 줄어든다
};

// ---- 상태 -------------------------------------------------
let G = null;
const fresh = () => ({
  running: false, over: false, paused: 0,
  min: 0, last: 0, fatTicks: 0, safeTicks: 0,
  safety: CFG.SAFE_START, fatigue: CFG.FAT_START,
  nextAt: 0,                    // 근무를 시작하자마자 첫 사건이 터진다. 그 뒤로는 15분 또는 30분마다
  pool: firstNotSleepy(shuffle(EVENT_LIST.slice())),
  sel: null,                    // 게시판 메모로 고른 사건 (행동은 이 사건에 적용된다)
  active: [],                   // { def, at, status: "alert" | "ring" | "ready", readyAt }
  done: [],                     // { def, at, action, correct, missed, auto }
  lenses: [],                   // { table, code, sentence, result, min }
  history: [],                  // { min, safety, fatigue }
  coffeeAt: -999,               // 마지막으로 커피를 마신 때
  napped: false,                // 쪽잠은 근무당 한 번
  ramen: null,                  // 컵라면도 근무당 한 번
  cam: "1F",
});
// 첫 사건(배열의 맨 끝, pop 으로 꺼낸다)이 피로도 사건이면 다른 것과 바꾼다
// 같은 주민이 나오는 사건은 한 판에 하나만 (장부 기록이 서로 모순되지 않게). 못 고르면 null
function takeEvent() {
  const whoOf = (d) => (d.entry || []).map((x) => x.who).filter(Boolean);
  const used = new Set(G.done.concat(G.active).flatMap((x) => whoOf(x.def)));
  for (let i = G.pool.length - 1; i >= 0; i--) {
    if (!whoOf(G.pool[i]).some((w) => used.has(w))) return G.pool.splice(i, 1)[0];
  }
  return null;
}
function firstNotSleepy(a) {
  if (a[a.length - 1].start === "auto") [a[0], a[a.length - 1]] = [a[a.length - 1], a[0]];
  return a;
}
function pick(list) { return list[Math.floor(Math.random() * list.length)]; }
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

// ---- DOM --------------------------------------------------
const $ = (id) => document.getElementById(id);
const el = {
  intro: $("intro"), game: $("game"), view: $("view"), desk: $("desk"),
  cctv: $("cctv-screen"), cctvTime: $("cctv-time"), cctvCam: $("cctv-cam"), caption: $("cctv-caption"),
  camTabs: $("cam-tabs"), camPrev: $("cam-prev"), camNext: $("cam-next"),
  clock: $("clock"), date: $("date"), safetyFill: $("safety-fill"), fatigueFill: $("fatigue-fill"),
  board: $("board-list"), boardCount: $("board-count"), phone: $("phone"), mug: $("mug"), mugCd: $("mug-cd"), nap: $("nap"), napCd: $("nap-cd"), ramen: $("ramen"), ramenCd: $("ramen-cd"), toast: $("toast"),
  btnMute: $("btn-mute"),
};

function mk(tag, className, text) {
  const n = document.createElement(tag);
  if (className) n.className = className;
  if (text !== undefined) n.textContent = text;
  return n;
}
function svgEl(tag, attrs, text) {
  const n = document.createElementNS("http://www.w3.org/2000/svg", tag);
  Object.entries(attrs || {}).forEach(([k, v]) => n.setAttribute(k, v));
  if (text !== undefined) n.textContent = text;
  return n;
}

// 게임 분 → "22:15"
const clockText = (min) => Ledger.stamp(min).slice(6);
const camLabel = (id) => (CAMS.find((c) => c.id === id) || {}).label || "";

// ---- 안전도 · 피로도 ----------------------------------------
function record() { G.history.push({ min: Math.min(CFG.END, G.min), safety: G.safety, fatigue: G.fatigue }); }

function changeSafety(d) {
  G.safety = Math.max(0, Math.min(100, G.safety + d));
  renderMeters(); record();
  if (G.safety <= 0) finish(false, "안전도가 0이 되었어요. 아파트가 위험해졌어요.");
}
function changeFatigue(d) {
  G.fatigue = Math.max(0, Math.min(100, G.fatigue + d));
  renderMeters(); record();
  if (G.fatigue >= 100) finish(false, "피로도가 100이 되었어요. 근무 중에 잠들어 버렸어요.");
}
function renderMeters() {
  el.safetyFill.style.width = G.safety + "%";
  el.safetyFill.classList.toggle("low", G.safety < CFG.SAFE_GOAL);
  el.fatigueFill.style.width = G.fatigue + "%";
  el.fatigueFill.classList.toggle("high", G.fatigue > CFG.BLUR_AT);
  el.view.classList.toggle("tired", G.fatigue > CFG.BLUR_AT);              // 70 넘으면 CCTV 가 흐려진다
  el.view.classList.toggle("very-tired", G.fatigue > 85);
}

// ---- 시계 -------------------------------------------------
function tick() {
  const now = performance.now();
  const dt = now - G.last;
  G.last = now;
  if (!G.running || G.over || G.paused > 0 || document.hidden) return;
  G.min = Math.min(CFG.END, G.min + dt / CFG.MS_PER_MIN);

  while (G.fatTicks < Math.floor(G.min / CFG.FAT_EVERY)) {                 // 10분마다 피로도 +5
    G.fatTicks += 1;
    changeFatigue(CFG.FAT_STEP);
    if (G.over) return;
  }
  while (G.safeTicks < Math.floor(G.min / CFG.SAFE_EVERY)) {               // 10분마다 안전도 -1
    G.safeTicks += 1;
    changeSafety(-CFG.SAFE_DECAY);
    if (G.over) return;
  }
  const next = G.min >= G.nextAt && G.nextAt <= CFG.SPAWN_LAST ? takeEvent() : null;
  if (next) {                                                              // 사건 발생
    spawn(next, G.nextAt);
    G.nextAt += pick(CFG.GAPS);
  }
  G.active.slice().forEach((ev) => { if (G.min >= ev.at + CFG.LIMIT) miss(ev); });   // 30분 지나면 놓침
  if (G.over) return;
  if (G.min >= CFG.END) { finish(G.safety >= CFG.SAFE_GOAL); return; }
  renderClock();
}

function renderClock() {
  const t = clockText(G.min);
  el.clock.textContent = t;
  const [mo, da] = Ledger.stamp(G.min).slice(0, 5).split("-").map(Number);
  el.date.textContent = `${mo}월 ${da}일`;
  el.cctvTime.textContent = `2026-${Ledger.stamp(G.min)}`;
  renderBoard();
  renderMug();
}

// ---- 사건 -------------------------------------------------
function spawn(def, at) {
  Ledger.addEventRows(def, at);                                // 단서 기록이 지금 장부에 붙는다
  if (def.start === "auto") {                                  // 피로도 사건: 바로 +20
    G.done.push({ def, at, auto: true });
    toast(`갑자기 졸음이 몰려온다… 피로도 +${CFG.FAT_EVENT}! 커피를 마셔요.`, "tired");
    glitch(0.8, 500);
    el.mug.classList.remove("call"); void el.mug.offsetWidth; el.mug.classList.add("call");
    changeFatigue(CFG.FAT_EVENT);
    return;
  }
  const ev = { def, at, status: def.start === "phone" ? "ring" : "alert", readyAt: null };
  G.active.push(ev);
  if (ev.status === "alert") {
    CctvView.addActor(def.id, def.cam);                        // 알림 없음: 플레이어가 CCTV 에서 직접 찾는다
  } else {
    startRing();
    toast(`${clockText(at)} · 전화가 울려요 ☎`, "ring");
  }
  renderBoard(); renderCams();
}

const titleOf = (ev) => (ev.status === "ring" ? "걸려 온 전화" : ev.def.title);

function miss(ev) {
  G.active = G.active.filter((x) => x !== ev);
  CctvView.removeActor(ev.def.id);
  G.done.push({ def: ev.def, at: ev.at, missed: true });
  if (modal && modal.caseOf === ev) closeModal();
  toast(`놓침: ${clockText(ev.at)} ${titleOf(ev)} · 안전도 ${CFG.MISS}`, "bad");
  Sfx.wrong();
  stopRingIfIdle();
  renderBoard(); renderCams();
  changeSafety(CFG.MISS);
}

// CCTV 에서 사건 대상을 눌렀다 → 조사 시작
function markFound(ev) {
  ev.status = "ready";
  ev.readyAt = G.min;
  CctvView.found(ev.def.id);
  Sfx.found();
  const b = $("found-badge"); b.classList.remove("hidden"); setTimeout(() => b.classList.add("hidden"), 1600);
  renderBoard(); renderCams();
  setTimeout(() => { if (!G.over) openCase(ev); }, 700);
}

// ---- 업무 게시판 -------------------------------------------
let boardSig = "";
function renderBoard() {
  if (!G) return;
  // 시계가 0.1초마다 부르므로, 내용이 그대로면 다시 그리지 않는다 (카드가 지워지면 클릭이 사라진다)
  const shown = G.active.filter((ev) => ev.status !== "alert");   // 아직 못 찾은 CCTV 사건은 게시판에 없다
  const sig = G.active.map((ev) => `${ev.def.id}/${ev.status}/${Math.max(0, Math.ceil(ev.at + CFG.LIMIT - G.min))}`).join(",") + `|${G.done.length}|${G.sel ? G.sel.def.id : ""}`;
  if (sig === boardSig) return;
  boardSig = sig;
  el.board.innerHTML = "";
  el.boardCount.textContent = shown.length ? `처리할 일 ${shown.length}건` : "";
  if (!shown.length) el.board.appendChild(mk("p", "board-empty", G.done.length ? "지금은 처리할 일이 없어요." : "아직 들어온 일이 없어요."));
  shown.slice().sort((a, b) => a.at - b.at).forEach((ev) => {
    const left = Math.max(0, Math.ceil(ev.at + CFG.LIMIT - G.min));
    const card = mk("button", "task-card " + ev.status); card.type = "button";
    const top = mk("span", "tc-top");
    top.append(mk("b", "tc-time", clockText(ev.at)), mk("span", "tc-status", ev.status === "alert" ? "● 미확인" : ev.status === "ring" ? "☎ 전화 받기" : G.sel === ev ? "✔ 선택됨" : "조사 중"));
    const bar = mk("span", "tc-bar"); const fill = mk("i"); fill.style.width = (left / CFG.LIMIT) * 100 + "%"; bar.appendChild(fill);
    card.append(top, mk("span", "tc-title", titleOf(ev)), bar, mk("span", "tc-left", `남은 시간 ${left}분`));
    card.classList.toggle("urgent", left <= 8);
    card.classList.toggle("sel", G.sel === ev);
    card.addEventListener("click", () => onCard(ev));
    el.board.appendChild(card);
  });
}

function onCard(ev) {
  Sfx.click();
  if (ev.status === "alert") {
    caption(`${camLabel(ev.def.cam)} 화면에서 이상한 것을 찾아 눌러요.`, true);
  } else if (ev.status === "ring") answerPhone(ev);
  else openCase(ev);
}

// ---- CCTV 카메라 전환 --------------------------------------
function setCam(id) {
  G.cam = id;
  CctvView.show(id);
  el.cctvCam.textContent = `CAM ${id} · ${camLabel(id).replace(/^\S+\s/, "")}`;
  glitch(0.25, 120);
  renderCams();
}
function camStep(dir) {
  const i = CAMS.findIndex((c) => c.id === G.cam);
  setCam(CAMS[(i + dir + CAMS.length) % CAMS.length].id);
  Sfx.click();
}
function renderCams() {
  el.camTabs.innerHTML = "";
  CAMS.forEach((c) => {
    const b = mk("button", "cam-tab" + (c.id === G.cam ? " on" : ""), c.id); b.type = "button";
    b.setAttribute("aria-label", `${c.label} 보기`);
    b.addEventListener("click", () => { setCam(c.id); Sfx.click(); });
    el.camTabs.appendChild(b);
  });
  caption(camLabel(G.cam));
}
function caption(text, warn) {
  el.caption.textContent = text;
  el.caption.classList.toggle("warn", !!warn);
}

function setupView() {
  el.camPrev.addEventListener("click", () => camStep(-1));
  el.camNext.addEventListener("click", () => camStep(1));
  document.addEventListener("keydown", (e) => {
    if (!G || !G.running || modal) return;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    const k = e.key.toLowerCase();
    if (k === "arrowleft" || k === "a") camStep(-1);
    else if (k === "arrowright" || k === "d") camStep(1);
    else return;
    e.preventDefault();
  });
  el.view.addEventListener("click", (e) => {
    if (!G || !G.running || G.over) return;
    const r = el.view.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * 2 - 1, y = -(((e.clientY - r.top) / r.height) * 2 - 1);
    const id = CctvView.pick(x, y);
    const ev = id && G.active.find((a) => a.def.id === id);
    if (!ev) { Sfx.click(); return; }
    if (ev.status === "alert") markFound(ev);
    else openCase(ev);
  });
}

// ---- CCTV 잡음 (랜덤한 때에 지지직) · 점프 스케어 ----------
let glitchTimer = null, glitchEnd = null;
function drawStatic(strength) {
  const c = $("cctv-static"), g = c.getContext("2d"), img = g.createImageData(c.width, c.height);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = Math.random() < 0.5 ? 0 : 255 * Math.random();
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255 * Math.min(1, 0.35 + strength * 0.5) * Math.random();
  }
  g.putImageData(img, 0, 0);
}
// strength 0~1.5, ms 길이
function glitch(strength, ms) {
  if (!CctvView.ok || el.game.classList.contains("hidden")) return;
  const v = el.view;
  v.classList.add("glitch");
  v.style.setProperty("--gk", String(strength));
  const sig = $("cctv-signal");
  sig.classList.toggle("hidden", !(strength > 0.9 || Math.random() < 0.3));
  let n = 0;
  const step = () => { drawStatic(strength); if (++n < ms / 45) glitchEnd = setTimeout(step, 45); else { v.classList.remove("glitch"); sig.classList.add("hidden"); } };
  clearTimeout(glitchEnd);
  step();
  if (!modal) Sfx.static(Math.min(1, strength));
}
function scheduleGlitch() {
  clearTimeout(glitchTimer);
  glitchTimer = setTimeout(() => {
    if (!modal && !document.hidden) glitch(0.3 + Math.random() * 0.8, 120 + Math.random() * 520);
    scheduleGlitch();
  }, 15000 + Math.random() * 20000);                          // 15~35초에 한 번쯤
}
function jumpScare() {
  if (modal) return;
  Sfx.scare();
  glitch(0.9, 260);
  const fl = $("cctv-flash");
  fl.classList.remove("on"); void fl.offsetWidth; fl.classList.add("on");
  const mon = document.querySelector(".monitor");
  mon.classList.remove("shake"); void mon.offsetWidth; mon.classList.add("shake");
}

// ---- 알림 한 줄 (모니터 위) --------------------------------
let toastTimer = null;
function toast(text, kind) {
  el.toast.textContent = text;
  el.toast.className = "toast show " + (kind || "");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.toast.classList.remove("show"), 3800);
}

// ---- 새 창(모달) ------------------------------------------
// pause: true 면 창이 열린 동안 시계가 멈춘다 (해설 · 안내 · 정산서)
let modal = null;

function openModal({ title, cls, onClose, pause, noClose, clock }) {
  closeModal();
  const opener = document.activeElement;
  const back = mk("div", "modal-backdrop");
  const box = mk("div", "modal " + (cls || ""));
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-modal", "true");
  box.setAttribute("aria-labelledby", "modal-title");
  const head = mk("div", "modal-head");
  const h = mk("h2", "", title); h.id = "modal-title";
  head.appendChild(h);
  const x = mk("button", "modal-close", "닫기 ✕"); x.type = "button";
  x.addEventListener("click", () => closeModal());
  if (!noClose) head.appendChild(x);
  const body = mk("div", "modal-body");
  let clockTimer = null;
  if (clock) {                                              // 시계가 흐르는 창: 창 바깥 위 오른쪽에 시계만의 작은 창을 따로 띄운다
    const c = mk("div", "clock-big"); const upd = () => { c.innerHTML = `<small>현재 시각</small><b>${clockText(G.min)}</b>`; };
    upd(); clockTimer = setInterval(upd, 250); box.append(c); box.classList.add("has-clock");
  }
  box.append(head, body);
  back.appendChild(box);
  document.body.appendChild(back);
  if (!noClose) back.addEventListener("mousedown", (e) => { if (e.target === back) closeModal(); });

  const onKey = (e) => {
    if (e.key === "Escape" && !noClose) { e.preventDefault(); closeModal(); return; }
    if (e.key !== "Tab") return;
    const f = [...box.querySelectorAll("button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea, summary, a[href], [tabindex]:not([tabindex='-1'])")].filter((n) => n.offsetParent !== null);
    if (!f.length) return;
    const first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  };
  document.addEventListener("keydown", onKey, true);
  if (pause && G) G.paused += 1;
  modal = { back, box, body, head, opener, onClose, onKey, pause, clockTimer };
  if (!noClose) x.focus();
  return modal;
}

function closeModal() {
  if (!modal) return;
  const m = modal;
  modal = null;
  document.removeEventListener("keydown", m.onKey, true);
  clearInterval(m.clockTimer);
  m.back.remove();
  if (m.pause && G) G.paused = Math.max(0, G.paused - 1);
  if (m.onClose) m.onClose();
  if (m.opener && document.contains(m.opener) && !m.opener.disabled) m.opener.focus();
}

// ---- 전화 -------------------------------------------------
let ringTimer = null;
function startRing() {
  el.phone.classList.add("ringing");
  if (ringTimer) return;
  Sfx.ring();
  ringTimer = setInterval(() => { if (G.paused === 0) Sfx.ring(); }, 1700);
}
function stopRingIfIdle() {
  if (G.active.some((ev) => ev.status === "ring")) return;
  el.phone.classList.remove("ringing");
  clearInterval(ringTimer); ringTimer = null;
}

function answerPhone(ev) {
  ev = ev || G.active.filter((x) => x.status === "ring").sort((a, b) => a.at - b.at)[0];
  if (!ev) { Sfx.click(); toast("조용하다… 전화가 오지 않았어요."); return; }
  ev.status = "ready";
  ev.readyAt = G.min;
  CctvView.addActor(ev.def.id, ev.def.cam);                    // 전화로 들은 대상이 CCTV에 보이는 사건 (그림이 없으면 아무 일 없음)
  stopRingIfIdle();
  Sfx.open();
  renderBoard();
  const c = ev.def.call;
  const m = openModal({ title: `☎ 전화 · ${c.room}호 ${c.who} (${c.animal})`, cls: "call-win" });
  const row = mk("div", "call-row");
  const ph = mk("div", "call-photo"); ph.innerHTML = portraitPx(c.animal);
  row.append(ph, mk("p", "call-text", "“" + c.text + "”"));
  m.body.appendChild(row);
  const a = mk("div", "check-actions end");
  const go = mk("button", "primary", "알겠습니다. 확인해 볼게요 ▶"); go.type = "button";
  go.addEventListener("click", () => openCase(ev));
  a.appendChild(go);
  m.body.appendChild(a);
  go.focus();
}

// ---- 사건 처리 창 ------------------------------------------
const uniqueLenses = (list) => [...new Map(list.map((l) => [l.code, l])).values()];
const lensesFor = (ev) => uniqueLenses(G.lenses.filter((l) => ev.readyAt !== null && l.min >= ev.readyAt));

function openCase(ev) {
  if (!G.active.includes(ev) || ev.status !== "ready") return;
  const d = ev.def;
  G.sel = ev; renderBoard();
  const m = openModal({ title: `사건 처리 · ${clockText(ev.at)} ${d.title}`, cls: "case-win", clock: true });
  m.caseOf = ev;
  const left = Math.max(0, Math.ceil(ev.at + CFG.LIMIT - G.min));
  const top = mk("div", "case-top");
  top.append(mk("span", "case-where", d.cam ? camLabel(d.cam) : ""), mk("span", "case-left" + (left <= 8 ? " urgent" : ""), `남은 시간 ${left}분 · 시간은 계속 흘러요`));
  m.body.appendChild(top);
  const sit = mk("div", "case-situation");
  if (d.call) {
    const ph = mk("div", "call-photo small"); ph.innerHTML = portraitPx(d.call.animal);
    sit.append(ph, mk("p", "", `${d.call.room}호 ${d.call.who}: “${d.call.text}”`));
  } else sit.appendChild(mk("p", "", d.desc));
  m.body.appendChild(sit);

  const step1 = mk("div", "case-step");
  step1.appendChild(mk("h3", "", "① 장부를 필터링해 근거 찾기"));
  step1.appendChild(mk("p", "hint", `살펴볼 장부: ${d.ledger}`));
  const books = mk("div", "case-books");
  [["entry", "출입표 열기"]].forEach(([k, label]) => {
    const b = mk("button", "case-book " + k, label); b.type = "button";
    b.addEventListener("click", () => Inv.openBook(k, () => { if (!G.over) openCase(ev); }));
    books.appendChild(b);
  });
  step1.appendChild(books);
  m.body.appendChild(step1);

  const step2 = mk("div", "case-step");
  step2.appendChild(mk("h3", "", "② 수칙에 맞는 행동"));
  step2.appendChild(mk("p", "hint", "창을 닫고 책상 · 벽의 물건을 눌러요: 연필(기록) · 마이크(방송) · 전화기(신고) · 전등 스위치(불 끄기) · 경비 모자(아무것도 안 함)."));
  const rb = mk("button", "", "수칙 다시 읽기"); rb.type = "button";
  rb.addEventListener("click", () => openRules(() => { if (!G.over) openCase(ev); }));
  step2.appendChild(rb);
  m.body.appendChild(step2);
}

// 책상 · 벽의 물건을 눌러 행동한다. 대상은 게시판에서 고른 사건 (사건이 하나뿐이면 자동)
function doAction(action) {
  if (!G || !G.running || G.over || modal) return;
  Sfx.click();
  const ready = G.active.filter((x) => x.status === "ready");
  const ev = G.sel && G.active.includes(G.sel) && G.sel.status === "ready" ? G.sel : ready.length === 1 ? ready[0] : null;
  if (!ev) { toast(ready.length ? "어느 사건에 대한 행동인지 게시판 메모를 먼저 눌러 골라요." : "지금은 행동할 사건이 없어요."); return; }
  if (!lensesFor(ev).length) { toast("먼저 장부를 필터링해 근거를 찾아요. (메모를 눌러 장부 열기)"); return; }
  resolve(ev, action);
}

// 행동을 하면 바로 안전도만 오르내린다. 정답 · 해설은 근무가 끝난 정산서에서 한꺼번에 보여 준다
function resolve(ev, action) {
  const d = ev.def, correct = action === d.answer, used = lensesFor(ev);
  G.active = G.active.filter((x) => x !== ev);
  if (G.sel === ev) G.sel = null;
  CctvView.removeActor(d.id);
  G.done.push({ def: d, at: ev.at, action, correct, lenses: used });
  stopRingIfIdle();
  renderBoard(); renderCams();
  if (correct) Sfx.correct(); else Sfx.wrong();
  toast(`${ACTION_LABEL[action]} · 안전도 ${correct ? "+" + CFG.RIGHT : CFG.WRONG}`, correct ? "" : "bad");
  changeSafety(correct ? CFG.RIGHT : CFG.WRONG);
}

// ---- 커피 미니게임: 떨리는 손으로 커피잔을 바로잡으며 쏟지 않고 마시기 ----
function renderMug() {
  const left = Math.ceil(G.coffeeAt + CFG.COFFEE_CD - G.min);
  el.mug.classList.toggle("cooling", left > 0);
  el.mugCd.textContent = left > 0 ? `${left}분` : "커피";
  el.nap.classList.toggle("cooling", G.napped || G.active.length > 0 || G.min > CFG.NAP_LAST);
  el.napCd.textContent = G.napped ? "다 잤음" : "쪽잠";
  renderRamen();
}

// 잔의 기울기 a(도)를 dt초만큼 움직인다. push: -1 왼쪽 / 0 / 1 오른쪽. 기울수록 더 빨리 넘어가고, 많이 기울면 커피(left %)가 쏟아진다
function cupStep(s, push, dt, shake) {
  s.t += dt;
  const wobble = shake * (Math.sin(s.t * 2.3 + s.p) + 0.8 * Math.sin(s.t * 4.1 + s.q));
  s.v = (s.v + (CFG.CUP_FALL * s.a + wobble + push * CFG.CUP_PUSH) * dt) * Math.exp(-0.9 * dt);
  s.a += s.v * dt;
  if (Math.abs(s.a) > 40) { s.a = Math.sign(s.a) * 40; s.v = 0; }
  s.left = Math.max(0, s.left - Math.max(0, Math.abs(s.a) - CFG.CUP_SPILL_AT) * CFG.CUP_SPILL * dt);
}
const coffeeDown = (left) => (left > 0 ? CFG.COFFEE_BASE + Math.round(CFG.COFFEE_MORE * left / 100) : 0);

function coffee() {
  if (!G || !G.running || G.over) return;
  const wait = Math.ceil(G.coffeeAt + CFG.COFFEE_CD - G.min);
  if (wait > 0) { Sfx.click(); toast(`커피가 아직 뜨거워요. ${wait}분 뒤에 마실 수 있어요.`); return; }
  const m = openModal({ title: "커피 한 잔 · 떨리는 손", cls: "coffee-win" });
  m.body.appendChild(mk("p", "hint", `잔이 기울면 반대쪽을 꾹 눌러 바로잡으세요 (◀ ▶ 방향키도 돼요). ${CFG.CUP_SEC}초 동안 커피를 많이 남길수록 피로도가 더 내려가고, 다 쏟으면 효과가 없어요. 피곤할수록 손이 더 떨려요.`));
  const stage = mk("div", "cup-stage");
  stage.innerHTML = `<svg viewBox="-10 -8 100 100" shape-rendering="crispEdges" aria-hidden="true">${px(62, 32, 16, 6, "#7a2f2a")}${px(72, 38, 6, 20, "#7a2f2a")}${px(62, 58, 16, 6, "#7a2f2a")}${px(8, 16, 56, 70, "#14161b")}${px(12, 20, 48, 62, "#8f3a31")}${px(12, 20, 8, 62, "#ad4d42")}<rect class="cup-coffee" x="16" y="20" width="40" height="58" fill="#3a2114"/>${px(20, 44, 32, 18, "#efe6c8")}<text x="36" y="57" text-anchor="middle" font-size="10" font-weight="800" fill="#8f3a31">경비실</text></svg>`;
  const go = mk("button", "primary big", "마시기 ▶"); go.type = "button";
  const L = mk("button", "cup-side l", "◀"), R = mk("button", "cup-side r", "▶");
  [[L, "왼쪽으로"], [R, "오른쪽으로"]].forEach(([b, name]) => { b.type = "button"; b.tabIndex = -1; b.disabled = true; b.setAttribute("aria-label", name + " 바로잡기"); });
  stage.append(L, R, go);
  const res = mk("p", "breath-res");
  m.body.append(stage, res);
  const cup = stage.firstChild, liquid = cup.querySelector(".cup-coffee");
  const s = { a: 0, v: 0, t: 0, p: Math.random() * 6.3, q: Math.random() * 6.3, left: 100 };
  let push = 0, raf = 0, last = 0;
  const finishCoffee = (closed) => {
    cancelAnimationFrame(raf); raf = 0;
    if (G.over) return;
    const down = closed ? 0 : coffeeDown(s.left);
    G.coffeeAt = G.min;
    if (down) Sfx.sip(); else Sfx.miss();
    changeFatigue(-down);
    renderMug();
    if (closed) { toast("커피를 마시다 말았어요. 효과가 없어요."); return; }
    res.textContent = down ? `커피 ${Math.ceil(s.left)}% 를 마셨어요 → 피로도 −${down}` : "다 쏟아 버렸어요… 효과가 없어요.";
    L.disabled = R.disabled = true;
    const a = mk("div", "check-actions end");
    const back = mk("button", "primary", "근무로 돌아가기 ▶"); back.type = "button";
    back.addEventListener("click", () => closeModal());
    a.appendChild(back); m.body.appendChild(a); back.focus();
  };
  const anim = (now) => {
    let dt = Math.min(0.1, (now - last) / 1000); last = now;       // 탭을 옮겼다 와도 한꺼번에 넘어가지 않게
    for (; dt > 0; dt -= 1 / 60) cupStep(s, push, Math.min(dt, 1 / 60), CFG.CUP_SHAKE + G.fatigue * CFG.CUP_SHAKE_FAT);
    cup.style.transform = `rotate(${s.a.toFixed(1)}deg)`;
    stage.classList.toggle("spill", Math.abs(s.a) > CFG.CUP_SPILL_AT);
    liquid.setAttribute("height", 58 * s.left / 100); liquid.setAttribute("y", 78 - 58 * s.left / 100);
    res.textContent = `남은 커피 ${Math.ceil(s.left)}% · ${Math.max(0, Math.ceil(CFG.CUP_SEC - s.t))}초`;
    if (s.left <= 0 || s.t >= CFG.CUP_SEC) finishCoffee(); else raf = requestAnimationFrame(anim);
  };
  const hold = (d) => { push = d; L.classList.toggle("on", d < 0); R.classList.toggle("on", d > 0); };
  [[L, -1], [R, 1]].forEach(([b, d]) => {
    b.addEventListener("pointerdown", (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); hold(d); });
    ["pointerup", "pointercancel", "lostpointercapture"].forEach((n) => b.addEventListener(n, () => { if (push === d) hold(0); }));
    b.addEventListener("contextmenu", (e) => e.preventDefault());  // 휴대폰에서 꾹 누르면 뜨는 메뉴
  });
  const keyDir = (e) => (e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0);
  m.box.addEventListener("keydown", (e) => { const d = keyDir(e); if (d && raf) { e.preventDefault(); hold(d); } });
  m.box.addEventListener("keyup", (e) => { const d = keyDir(e); if (d && push === d) hold(0); });
  go.addEventListener("click", () => {
    go.remove();
    L.disabled = R.disabled = false;
    stage.tabIndex = 0; stage.focus({ preventScroll: true });
    last = performance.now(); raf = requestAnimationFrame(anim);
  });
  m.onClose = () => { if (raf) finishCoffee(true); };              // 시작하기 전에 닫으면 기회가 남는다
  go.focus();
}

// ---- 컵라면: 흔들리는 컵에 표시선까지 물을 붓고, 익으면 불기 전에 먹기 (근무당 한 번) ----
// G.ramen: null(아직) → { water, line, at } (익는 중) → "eaten"
const ramenAge = () => (G.ramen && G.ramen !== "eaten" ? G.min - G.ramen.at : 0);
function ramenTaste(water, line, age) {
  if (age > CFG.RAMEN_COOK + CFG.RAMEN_SOGGY) return "soggy";
  return water < line - CFG.RAMEN_OK ? "salty" : water > line + CFG.RAMEN_OK ? "bland" : "good";
}
function renderRamen() {
  const cooking = G.ramen && G.ramen !== "eaten", left = Math.ceil(CFG.RAMEN_COOK - ramenAge());
  const ready = Boolean(cooking && left <= 0);
  el.ramen.classList.toggle("cooling", G.ramen === "eaten" || Boolean(cooking && !ready));
  el.ramenCd.textContent = G.ramen === "eaten" ? "다 먹음" : ready ? "먹기!" : cooking ? `${left}분` : "컵라면";
  if (ready && !el.ramen.classList.contains("ready") && !G.over) toast("컵라면이 다 익었어요! 불기 전에 먹어요.");
  el.ramen.classList.toggle("ready", ready);
}

// 주전자 놀이를 dt초만큼 진행한다. x 는 화면 너비의 0~100. 물은 POUR_FALL초 뒤에 떨어지므로 움직이는 컵의 앞쪽을 노려야 한다
function pourStep(s, dt) {
  s.t += dt;
  const k = s.t * CFG.BOWL_SPEED;
  s.cup = 50 + 22 * Math.sin(k * 1.3 + s.p) + 9 * Math.sin(k * 2.7 + s.q);
  s.flow = s.held && s.tank > 0 ? Math.min(CFG.POUR_MAX, Math.max(8, s.flow + CFG.POUR_UP * dt)) : 0;
  if (s.flow) { const amt = Math.min(s.tank, s.flow * dt); s.tank -= amt; s.drops.push({ x: s.x, amt, at: s.t }); }
  while (s.drops.length && s.t - s.drops[0].at >= CFG.POUR_FALL) {
    const d = s.drops.shift();
    if (Math.abs(d.x - s.cup) <= CFG.BOWL_HALF) s.water = Math.min(100, s.water + d.amt); else s.spills.add(Math.round(d.x / 2) * 2);
  }
}

// 220 × 125 칸짜리 도트 그림. 컵 안쪽 높이 60칸 = 물 100%
function drawPour(c, s, line) {
  const r = (x, y, w, h, col) => { c.fillStyle = col; c.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); };
  const X = (v) => v * 2.2, half = X(CFG.BOWL_HALF), cx = X(s.cup), kx = X(s.x), top = 52, bottom = 112, level = bottom - 60 * s.water / 100;
  r(0, 0, 220, 125, "#2a2f42"); r(0, 114, 220, 11, "#5a4230"); r(0, 114, 220, 2, "#7a5a40");
  s.spills.forEach((x) => r(X(x) - 5, 116, 10, 3, "#8fc7e6"));
  r(cx - half - 4, top, half * 2 + 8, 62, "#14161b"); r(cx - half - 2, top, half * 2 + 4, 60, "#e0a02c"); r(cx - half, top, half * 2, 60, "#f3ead0");
  for (let y = 88; y < bottom; y += 4) r(cx - half, y, half * 2, 2, y % 8 ? "#cf9f38" : "#e8c25a");
  c.globalAlpha = 0.65; r(cx - half, level, half * 2, bottom - level, "#d66028"); c.globalAlpha = 1;
  if (s.water > 0) r(cx - half, level, half * 2, 1, "#ffb27a");
  const ly = bottom - 60 * line / 100;
  for (let x = -half - 8; x < half + 8; x += 6) r(cx + x, ly, 4, 2, "#ff3b4e");
  s.drops.forEach((d) => { const f = (s.t - d.at) / CFG.POUR_FALL, end = Math.abs(d.x - s.cup) <= CFG.BOWL_HALF ? level : 114; r(X(d.x) - 2, 30 + (end - 30) * f * f, 4, 6, "#bfe6ff"); });
  const y = s.flow ? 3 : 0;                                        // 부을 때 주둥이를 낮춘다
  r(kx - 3, 18 + y, 6, 9, "#14161b"); r(kx - 2, 18 + y, 4, 8, "#b8c0d0"); r(kx + 1, 16 + y, 10, 6, "#14161b"); r(kx + 1, 17 + y, 10, 4, "#b8c0d0");
  r(kx + 9, 6, 34, 22, "#14161b"); r(kx + 11, 8, 30, 18, "#b8c0d0"); r(kx + 11, 8, 30, 4, "#e2e7f0"); r(kx + 20, 2, 12, 5, "#14161b"); r(kx + 22, 3, 8, 3, "#5b3a22");
  r(kx + 13, 14, 26, 8, "#14161b"); r(kx + 14, 15, 24 * s.tank / s.full, 6, "#4f9dff");   // 남은 물
}

function ramen() {
  if (!G || !G.running || G.over) return;
  if (G.ramen === "eaten") { Sfx.click(); toast("컵라면은 하나뿐이었어요."); return; }
  if (G.ramen) { eatRamen(); return; }
  const line = 60 + Math.random() * 25;                            // 표시선 높이(%)는 매번 다르다
  const m = openModal({ title: "컵라면 · 흔들리는 주전자", cls: "ramen-win" });
  m.body.appendChild(mk("p", "hint", `주전자를 좌우로 움직이며 꾹 누르면 물이 나와요 (방향키 + 스페이스도 돼요). 물이 조금 늦게 떨어지니 컵이 가는 쪽을 노리세요. ${CFG.POUR_SEC}초 안에 빨간 점선까지 채우고 뚜껑을 덮어요. 맞으면 피로도 −${CFG.RAMEN_GOOD}, 적으면 짜고 많으면 싱거워서 +${CFG.RAMEN_BAD}. 근무당 한 번뿐이에요.`));
  const cv = mk("canvas", "ramen-stage"); cv.width = 220; cv.height = 125; cv.tabIndex = 0;
  cv.setAttribute("role", "img"); cv.setAttribute("aria-label", "움직이는 컵라면과 주전자");
  const lid = mk("button", "primary big", "뚜껑 덮기 ▶"); lid.type = "button"; lid.disabled = true;
  const res = mk("p", "breath-res");
  m.body.append(cv, res, lid);
  const c = cv.getContext("2d"), full = line * CFG.KETTLE;
  const s = { t: 0, x: 50, cup: 50, p: Math.random() * 6.3, q: Math.random() * 6.3, held: false, flow: 0, water: 0, tank: full, full, drops: [], spills: new Set() };
  let began = 0, closing = false, move = 0, raf = 0, last = performance.now();
  const save = () => {
    cancelAnimationFrame(raf); raf = 0;
    if (G.over || G.ramen) return;
    G.ramen = { water: s.water, line, at: G.min };
    renderMug();
    toast(`뚜껑을 덮었어요. ${CFG.RAMEN_COOK}분 뒤에 컵라면을 눌러 먹어요.`);
  };
  const close = () => { closing = true; s.held = false; lid.disabled = true; };   // 떨어지는 중인 물까지 받고 덮는다
  const anim = (now) => {
    let dt = Math.min(0.1, (now - last) / 1000); last = now;
    s.x = Math.max(5, Math.min(95, s.x + move * 80 * dt));
    for (; dt > 0; dt -= 1 / 60) pourStep(s, Math.min(dt, 1 / 60));
    drawPour(c, s, line);
    const left = began ? CFG.POUR_SEC - (s.t - began) : CFG.POUR_SEC;
    res.textContent = `주전자 물 ${Math.ceil(100 * s.tank / full)}% · ${Math.max(0, Math.ceil(left))}초`;
    if (!closing && (left <= 0 || s.tank <= 0)) close();
    if (closing && !s.drops.length) { save(); if (modal === m) closeModal(); return; }
    raf = requestAnimationFrame(anim);
  };
  const press = () => { if (closing) return; if (!began) { began = s.t; lid.disabled = false; } s.held = true; };
  const release = () => { s.held = false; };
  const aim = (e) => { const b = cv.getBoundingClientRect(); s.x = Math.max(5, Math.min(95, (e.clientX - b.left) / b.width * 100)); };
  cv.addEventListener("pointerdown", (e) => { cv.setPointerCapture(e.pointerId); aim(e); press(); });
  cv.addEventListener("pointermove", aim);
  ["pointerup", "pointercancel", "lostpointercapture", "blur"].forEach((n) => cv.addEventListener(n, () => { release(); move = 0; }));
  cv.addEventListener("contextmenu", (e) => e.preventDefault());   // 휴대폰에서 꾹 누르면 뜨는 메뉴
  const dir = (e) => (e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0);
  cv.addEventListener("keydown", (e) => { if (dir(e)) { e.preventDefault(); move = dir(e); } else if (e.key === " ") { e.preventDefault(); if (!e.repeat) press(); } });
  cv.addEventListener("keyup", (e) => { if (dir(e) && move === dir(e)) move = 0; else if (e.key === " ") release(); });
  lid.addEventListener("click", close);
  m.onClose = () => { cancelAnimationFrame(raf); if (began) save(); };   // 붓다가 닫으면 그만큼만 부은 것. 붓기 전이면 기회가 남는다
  raf = requestAnimationFrame(anim);
  cv.focus();
}

function eatRamen() {
  if (ramenAge() < CFG.RAMEN_COOK) { Sfx.click(); toast(`아직 덜 익었어요. ${Math.ceil(CFG.RAMEN_COOK - ramenAge())}분만 더 기다려요.`); return; }
  const taste = ramenTaste(G.ramen.water, G.ramen.line, ramenAge()), before = G.fatigue;
  G.ramen = "eaten";
  Sfx.sip();
  renderRamen();
  changeFatigue(taste === "good" ? -CFG.RAMEN_GOOD : CFG.RAMEN_BAD);
  if (G.over) return;
  const text = { good: "딱 맞아요! 맛있는 컵라면", salty: "물을 너무 적게 넣어서 너무 짜요…", bland: "물이 너무 많아서 싱거워요…", soggy: "퉁퉁 불어 버렸어요…" }[taste];
  toast(`${text} · 피로도 ${taste === "good" ? "−" + (before - G.fatigue) : "+" + (G.fatigue - before)}`, taste === "good" ? "good" : "tired");
}

// ---- 쪽잠 미니게임: 꿈속에 가득한 유령 가운데 목록에 나온 유령만 찾기 (근무당 한 번) ----
// 그림은 DREAM.w × DREAM.h 칸이고 화면보다 커서 끌어서 본다. 자리와 생김새는 잘 때마다 새로 뽑는다.
const DREAM = { w: 480, h: 320, pad: 2 };
// 찾을 유령 후보. 저마다 그림에 딱 한 마리만 있다 (나머지 유령은 DECOYS 에서만 뽑으므로 겹치지 않는다)
const GHOST_TARGETS = [
  { name: "빨간 방울모자", hat: "night", hc: "#e5484d" }, { name: "노란 왕관", hat: "crown", hc: "#ffd84d" },
  { name: "분홍 리본", hat: "bow", hc: "#ff8fc0" },       { name: "초록 헤드폰", hat: "phones", hc: "#4fd08a" },
  { name: "파란 우산", hold: "umbrella", oc: "#4f9dff" }, { name: "빨간 풍선", hold: "balloon", oc: "#e5484d" },
  { name: "초록 책", hold: "book", oc: "#4fd08a" },       { name: "노란 열쇠", hold: "key", oc: "#ffd84d" },
  { name: "켜진 촛불", hold: "candle", oc: "#ffb347" },   { name: "초록 목도리", scarf: "#4fd08a" },
  { name: "동그란 안경", eyes: "glasses" }, { name: "눈이 하나", eyes: "one" }, { name: "울고 있음", eyes: "cry" },
];
const DECOYS = {
  hat: [["night", "#4f9dff"], ["night", "#4fd08a"], ["night", "#ffd84d"], ["party", "#ffd84d"], ["party", "#e5484d"], ["bow", "#4f9dff"], ["bow", "#e5484d"], ["phones", "#e5484d"], ["phones", "#4f9dff"]],
  hold: [["umbrella", "#e5484d"], ["umbrella", "#ffd84d"], ["umbrella", "#4fd08a"], ["balloon", "#4f9dff"], ["balloon", "#4fd08a"], ["balloon", "#ffd84d"], ["book", "#e5484d"], ["book", "#4f9dff"], ["mug", "#ffd84d"], ["mug", "#e5484d"], ["candle", "#6b6488"]],
  scarf: ["#e5484d", "#4f9dff", "#ffd84d"],
  eyes: ["dot", "dot", "dot", "sleep", "shades", "wide"],
};
const px = (x, y, w, h, c) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${c}"/>`;

function ghostSvg(g) {
  const K = "#1a1330", c = g.hc, o = g.oc;
  const eyes = {
    dot: px(4, 6, 2, 3, K) + px(10, 6, 2, 3, K),
    wide: px(3, 6, 3, 3, K) + px(10, 6, 3, 3, K),
    sleep: px(3, 8, 4, 1, K) + px(9, 8, 4, 1, K),
    shades: px(2, 6, 5, 3, K) + px(9, 6, 5, 3, K) + px(7, 6, 2, 1, K),
    glasses: px(2, 5, 5, 5, K) + px(9, 5, 5, 5, K) + px(3, 6, 3, 3, "#fff") + px(10, 6, 3, 3, "#fff") + px(4, 7, 1, 1, K) + px(11, 7, 1, 1, K) + px(7, 6, 2, 1, K),
    one: px(5, 5, 6, 5, "#fff") + px(7, 6, 3, 3, K),
    cry: px(4, 6, 2, 2, K) + px(10, 6, 2, 2, K) + px(4, 8, 2, 6, "#7fd4ff") + px(10, 8, 2, 6, "#7fd4ff"),
  }[g.eyes || "dot"];
  const hat = {
    night: px(3, -1, 10, 3, "#fff") + px(4, -4, 8, 3, c) + px(6, -7, 6, 3, c) + px(10, -8, 4, 3, c) + px(13, -7, 3, 3, "#fff"),
    party: px(4, -2, 8, 3, c) + px(5, -5, 6, 3, c) + px(7, -8, 2, 3, c) + px(5, -4, 2, 1, "#fff") + px(9, -2, 2, 1, "#fff"),
    crown: px(3, -2, 10, 3, c) + px(3, -6, 2, 4, c) + px(7, -7, 2, 5, c) + px(11, -6, 2, 4, c) + px(7, -1, 2, 1, "#e5484d"),
    bow: px(2, -4, 4, 6, c) + px(10, -4, 4, 6, c) + px(6, -2, 4, 3, c) + px(7, -2, 2, 3, "#fff"),
    phones: px(2, -2, 12, 2, c) + px(0, 0, 2, 4, c) + px(14, 0, 2, 4, c) + px(-1, 4, 3, 6, c) + px(14, 4, 3, 6, c),
  }[g.hat] || "";
  const hold = {
    umbrella: px(19, -4, 1, 18, "#d8d2f0") + px(13, -5, 13, 3, o) + px(15, -7, 9, 2, o) + px(18, -8, 3, 1, o) + px(13, -2, 2, 1, o) + px(24, -2, 2, 1, o),
    balloon: px(20, 2, 1, 11, "#d8d2f0") + px(17, -7, 7, 9, o) + px(18, -8, 5, 11, o) + px(18, -6, 2, 2, "#fff"),
    book: px(15, 7, 9, 8, o) + px(17, 9, 5, 2, "#fff") + px(15, 14, 9, 1, "#fff"),
    key: px(16, 6, 5, 5, o) + px(18, 8, 1, 1, K) + px(18, 11, 1, 6, o) + px(19, 13, 2, 1, o) + px(19, 15, 2, 1, o),
    candle: px(17, 8, 4, 7, "#f3ead0") + px(18, 4, 2, 4, o) + (o === "#ffb347" ? px(18, 6, 2, 2, "#fff") : ""),
    mug: px(16, 8, 6, 6, o) + px(22, 9, 2, 4, o) + px(17, 8, 4, 1, "#5a3a2a"),
  }[g.hold] || "";
  return `<path d="M3 1H5V0H11V1H13V4H16V18H13V16H10V18H6V16H3V18H0V4H3Z" fill="${g.c}" stroke="${K}" stroke-width="2" paint-order="stroke"/>${eyes}`
    + (g.scarf ? px(0, 11, 16, 3, g.scarf) + px(10, 13, 3, 4, g.scarf) : "") + hat + hold;
}

// 가구: [너비, 높이, 그림]. 왼쪽 위가 (0, 0)
const DREAM_PROPS = [
  [36, 46, () => px(0, 0, 36, 46, "#4a3360") + [3, 17, 31].map((y) => px(3, y, 30, 12, "#171029") + [3, 7, 12, 16, 21, 25, 29].map((x) => px(x, y + pick([1, 2, 4]), 3, 11, pick(["#7a3f5c", "#3f5a7a", "#6a5a3f", "#3f7a6a", "#54407a"]))).join("")).join("")],
  [34, 32, () => px(0, 0, 34, 24, "#4b4a6b") + px(3, 3, 28, 17, "#141c30") + [5, 9, 13, 17].map((y) => px(3, y, 28, 1, "#22304e")).join("") + px(28, 21, 3, 2, "#c0475a") + px(14, 24, 6, 5, "#3a3957") + px(7, 29, 20, 3, "#3a3957")],
  [46, 24, () => px(0, 0, 4, 24, "#5a3f6e") + px(42, 6, 4, 18, "#5a3f6e") + px(4, 8, 38, 10, "#54619a") + px(5, 5, 11, 6, "#cfd6ec") + px(18, 8, 24, 3, "#7683bd") + px(4, 18, 38, 3, "#4a3360")],
  [16, 38, () => px(3, 0, 10, 3, "#8a6394") + px(1, 3, 14, 8, "#8a6394") + px(4, 11, 8, 1, "#ffe9a8") + px(7, 11, 2, 24, "#4f3659") + px(3, 35, 10, 3, "#4f3659")],
  [26, 34, () => px(0, 0, 26, 34, "#4b4a6b") + [3, 13, 23].map((y) => px(3, y, 20, 9, "#5d5c80") + px(10, y + 4, 6, 1, "#25243c")).join("")],
  [30, 20, () => px(0, 2, 18, 18, "#6b5170") + px(0, 2, 18, 3, "#86688c") + px(7, 2, 3, 18, "#8f7a78") + px(16, 8, 14, 12, "#5d4663") + px(16, 8, 14, 2, "#77597e")],
  [18, 44, () => px(1, 0, 16, 44, "#573a4c") + px(3, 3, 12, 12, "#d8cfae") + px(8, 5, 2, 5, "#1a1330") + px(8, 8, 5, 2, "#1a1330") + px(5, 19, 8, 18, "#24182e") + px(8, 19, 2, 11, "#a98a4a") + px(7, 29, 4, 4, "#a98a4a")],
  [22, 30, () => px(6, 0, 10, 7, "#3f6b5c") + px(0, 5, 11, 8, "#355c50") + px(10, 7, 12, 8, "#4a7a68") + px(4, 12, 14, 6, "#3f6b5c") + px(5, 19, 12, 11, "#8a4a50") + px(4, 18, 14, 3, "#a35a60")],
  [40, 16, () => px(6, 4, 28, 12, "#5a4f86") + px(0, 8, 40, 8, "#5a4f86") + px(12, 0, 14, 6, "#5a4f86") + px(12, 1, 10, 2, "#7468a5") + px(4, 9, 8, 2, "#7468a5")],
];

// 줄줄이 유령과 가구를 채우고, 덜 가려진 자리에 찾을 후보를 넣는다. 돌려주는 값 = { svg, goals }
function makeDream() {
  const rnd = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
  const items = [];
  for (let base = 28; base < DREAM.h + 10; base += 23) {
    for (let x = rnd(-6, 6); x < DREAM.w - 18;) {
      const y = base + rnd(-4, 4);
      if (Math.random() < 0.2) {
        const [w, h, draw] = pick(DREAM_PROPS);
        items.push({ x, y: y - h, w, h, base: y, draw }); x += w + rnd(1, 5);
      } else {
        items.push({ x, y: y - 18, ghost: {}, base: y }); x += rnd(22, 30);
      }
    }
  }
  items.sort((a, b) => a.base - b.base);
  const area = (i) => (i.ghost ? { x: i.x - 1, y: i.y - 8, w: 27, h: 26 } : i);     // 모자와 든 물건까지
  const covered = (n) => {                                        // 앞에 그려지는 것들이 가리는 비율
    const a = area(items[n]);
    return items.slice(n + 1).reduce((s, o) => {
      const b = area(o);
      return s + Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
    }, 0) / (a.w * a.h);
  };
  const inside = (i) => i.x >= 4 && i.x <= DREAM.w - 30 && i.y >= 10 && i.y <= DREAM.h - 20;
  const free = shuffle(items.map((i, n) => [i, n]).filter(([i]) => i.ghost && inside(i)).map(([i, n]) => ({ i, cover: covered(n) }))).sort((a, b) => (a.cover > 0.2) - (b.cover > 0.2) || (a.cover > 0.2 ? a.cover - b.cover : 0)).map((f) => f.i);
  const goals = [];
  shuffle(GHOST_TARGETS.slice()).forEach((t, n) => {              // 앞의 NAP_GHOSTS 마리가 목록에 나온다. 서로 멀리 떨어뜨린다
    const far = (d) => free.find((i) => !i.goal && goals.every((g) => Math.hypot(g.x - i.x, g.y - i.y) >= d));
    const slot = (n < CFG.NAP_GHOSTS && (far(110) || far(70))) || free.find((i) => !i.goal);
    slot.goal = true; slot.ghost = Object.assign({}, t);
    if (n < CFG.NAP_GHOSTS) goals.push(slot);
  });
  items.filter((i) => i.ghost).forEach((i) => {
    if (!i.goal) {
      const g = i.ghost;
      g.eyes = pick(DECOYS.eyes);
      if (Math.random() < 0.4) [g.hat, g.hc] = pick(DECOYS.hat);
      if (Math.random() < 0.4) [g.hold, g.oc] = pick(DECOYS.hold);
      if (Math.random() < 0.15) g.scarf = pick(DECOYS.scarf);
    }
    i.ghost.c = pick(["#a79ed0", "#9288be", "#b9b1dc", "#8f97c4"]);
  });
  const sky = px(0, 0, DREAM.w, DREAM.h, "#2b2148") + Array.from({ length: 60 }, () => px(rnd(0, DREAM.w), rnd(0, DREAM.h), rnd(20, 70), rnd(4, 14), pick(["#33285a", "#251c40", "#30264f"]))).join("");
  const svg = `<svg viewBox="0 0 ${DREAM.w} ${DREAM.h}" shape-rendering="crispEdges" role="img" aria-label="유령이 가득한 꿈속">${sky}${items.map((i) => `<g transform="translate(${i.x} ${i.y})">${i.ghost ? ghostSvg(i.ghost) : i.draw()}</g>`).join("")}</svg>`;
  return { svg, goals };
}

function nap() {
  if (!G || !G.running || G.over) return;
  const no = G.napped ? "쪽잠은 하루에 한 번뿐이에요."
    : G.active.length ? "처리할 사건이 남아 있어서 잘 수 없어요."
    : G.min > CFG.NAP_LAST ? "퇴근이 얼마 남지 않았어요. 지금 자면 안 돼요." : "";
  if (no) { Sfx.click(); toast(no); return; }
  const m = openModal({ title: "몰래 쪽잠 · 숨은 악령 찾기", cls: "nap-win", pause: true });
  m.body.appendChild(mk("p", "hint", `그림을 끌어서 움직이며 유령들 사이에 숨은 악령 ${CFG.NAP_GHOSTS}마리를 ${CFG.NAP_SEC}초 안에 찾아 누르세요. 생김새는 아래 악령 목록에 있어요. 틀리면 ${CFG.NAP_WRONG_SEC}초가 줄어요. 모두 찾으면 피로도 0, 일부만 찾으면 −${CFG.NAP_SOME}, 하나도 못 찾으면 +${CFG.NAP_BAD}. 오늘 밤 한 번만, ${CFG.NAP_MIN}분 동안 자요.`));
  const stage = mk("div", "nap-stage");
  const go = mk("button", "primary big", "잠들기 ▶"); go.type = "button";
  const list = mk("ul", "nap-list");
  const res = mk("p", "breath-res");
  stage.appendChild(go);
  m.body.append(stage, list, res);
  const found = new Set();
  let goals = [], endAt = 0, timer = null, drag = null, dragged = false;
  const show = () => { res.textContent = `찾은 악령 ${found.size} / ${CFG.NAP_GHOSTS} · ${Math.max(0, Math.ceil((endAt - performance.now()) / 1000))}초`; };
  const end = () => {
    clearInterval(timer); timer = null;
    const good = found.size > 0, all = found.size >= CFG.NAP_GHOSTS;
    const msg = wakeUp(all, good);
    toast(msg, good ? "good" : "tired");
    if (modal !== m) return;                                      // 도중에 창을 닫았다
    stage.className = "nap-stage " + (good ? "good" : "bad");
    stage.replaceChildren(mk("p", "nap-end", all ? "꿀잠!" : good ? "선잠" : "악몽…"));
    res.textContent = msg;
    const a = mk("div", "check-actions end");
    const back = mk("button", "primary", "근무로 돌아가기 ▶"); back.type = "button";
    back.addEventListener("click", () => closeModal());
    a.appendChild(back); m.body.appendChild(a); back.focus();
  };
  const tick = () => { if (performance.now() >= endAt) end(); else show(); };
  // 끌어서 이동: 손가락은 브라우저 스크롤이 해 주므로 마우스만 직접 한다
  stage.addEventListener("pointerdown", (e) => { dragged = false; drag = timer && e.pointerType === "mouse" ? { x: e.clientX, y: e.clientY, l: stage.scrollLeft, t: stage.scrollTop } : null; });
  stage.addEventListener("pointermove", (e) => {
    if (!drag) return;
    if (!(e.buttons & 1)) { drag = null; return; }
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (Math.hypot(dx, dy) > 6) dragged = true;
    if (dragged) { stage.scrollLeft = drag.l - dx; stage.scrollTop = drag.t - dy; }
  });
  stage.addEventListener("click", (e) => {
    if (!timer || dragged || e.target === go) return;
    const svg = stage.firstChild, box = svg.getBoundingClientRect(), k = box.width / DREAM.w;
    const x = (e.clientX - box.left) / k, y = (e.clientY - box.top) / k;
    const i = goals.findIndex((g) => x >= g.x - DREAM.pad && x <= g.x + (g.ghost.hold ? 26 : 16) + DREAM.pad && y >= g.y - (g.ghost.hat || g.ghost.hold ? 8 : 0) - DREAM.pad && y <= g.y + 18 + DREAM.pad);
    if (found.has(i)) return;
    if (i >= 0) {
      found.add(i); Sfx.hit();
      svg.insertAdjacentHTML("beforeend", `<rect x="${goals[i].x - 4}" y="${goals[i].y - 11}" width="33" height="32" fill="none" stroke="#fd6" stroke-width="2"/>`);
      list.children[i].classList.add("found");
      if (found.size >= goals.length) { end(); return; }
    } else {
      endAt -= CFG.NAP_WRONG_SEC * 1000; Sfx.miss();
      const w = mk("span", "nap-wrong", `−${CFG.NAP_WRONG_SEC}초`);
      w.style.left = x * k + "px"; w.style.top = y * k + "px";
      stage.appendChild(w); setTimeout(() => w.remove(), 700);
    }
    tick();
  });
  go.addEventListener("click", () => {
    G.napped = true;
    const dream = makeDream();
    goals = dream.goals;
    stage.classList.add("play");
    stage.innerHTML = dream.svg;
    list.before(mk("h3", "nap-title", "악령 목록"));
    goals.forEach((g) => {
      const li = mk("li");
      li.innerHTML = `<svg viewBox="-3 -10 31 30" shape-rendering="crispEdges" aria-hidden="true">${ghostSvg(g.ghost)}</svg>`;
      li.appendChild(mk("span", "", g.ghost.name));
      list.appendChild(li);
    });
    stage.tabIndex = 0; stage.focus({ preventScroll: true });     // 방향키로도 움직인다
    stage.scrollLeft = (stage.scrollWidth - stage.clientWidth) / 2; stage.scrollTop = (stage.scrollHeight - stage.clientHeight) / 2;
    endAt = performance.now() + CFG.NAP_SEC * 1000;
    timer = setInterval(tick, 100);
    show();
  });
  m.onClose = () => { if (timer) end(); };                        // 시작한 뒤 닫으면 그때까지 찾은 만큼만
  go.focus();
}

// 30분이 지난 것으로 하고 결과를 적용한다. 돌려주는 값 = 결과 문장
function wakeUp(all, good) {
  G.min += CFG.NAP_MIN;
  G.fatTicks = Math.floor(G.min / CFG.FAT_EVERY);                  // 자는 동안은 피로도가 쌓이지 않는다
  if (G.nextAt < G.min) {                                         // 자는 사이 터질 사건은 깨자마자
    G.nextAt = G.min;
    if (G.pool.length) firstNotSleepy(G.pool);                    // 악몽 직후 졸음(+20)이면 바로 끝나 버린다
  }
  const before = G.fatigue;
  changeFatigue(all ? -before : good ? -CFG.NAP_SOME : Math.max(0, Math.min(CFG.NAP_BAD_MAX, before + CFG.NAP_BAD) - before));
  if (good) Sfx.correct(); else { Sfx.wrong(); glitch(0.8, 500); }
  renderClock();
  const t = clockText(G.min);
  if (all) return `꿀잠을 잤어요! 피로도 0 · ${t}`;
  return good ? `선잠을 잤어요. 피로도 −${before - G.fatigue} · ${t}` : `악몽을 꿨어요… 피로도 +${G.fatigue - before} · ${t}`;
}

// ---- 아파트 수칙 -------------------------------------------

// ---- 야간 경비 수칙 메모지 (시작할 때 · 책장 아래 메모를 누르면 다시) ----
function openRules(onClose, pause) {   // pause: 시작할 때만 true
  const m = openModal({ title: "야간 경비 수칙", cls: "rules-win", onClose, pause });
  const paper = mk("div", "rules-memo");
  paper.appendChild(mk("h4", "", "야간 경비 수칙"));
  const ol = mk("ol");
  RULES.forEach((r) => {
    const li = mk("li");
    li.append(mk("span", "", r.text + " → "), mk("b", "rule-act", ACTION_LABEL[r.act]), mk("em", "rule-obj", ACTIONS.find((a) => a.id === r.act).obj));
    ol.appendChild(li);
  });
  paper.appendChild(ol);
  m.body.appendChild(paper);
  const a = mk("div", "check-actions end");
  const ok = mk("button", "primary big", "확인 ▶"); ok.type = "button";
  ok.addEventListener("click", () => closeModal());
  a.appendChild(ok);
  m.body.appendChild(a);
  ok.focus();
}

// ---- 근무 안내 (시작할 때 한 번): 그림 5장 ----
const GUIDE = [
  { title: "CCTV를 확인한다", sub: "이상한 것이 보이면 누른다", svg: `
    <rect x="22" y="8" width="116" height="74" rx="6" fill="#2b2f38" stroke="#14161b" stroke-width="3"/>
    <rect x="30" y="15" width="100" height="58" fill="#3d4740"/>
    <rect x="30" y="52" width="100" height="21" fill="#26302e"/>
    <rect x="72" y="27" width="16" height="27" fill="#6b4a36" stroke="#14161b" stroke-width="1.5"/>
    <rect x="40" y="30" width="16" height="11" fill="#0b1622"/><rect x="104" y="30" width="16" height="11" fill="#0b1622"/>
    <ellipse cx="50" cy="60" rx="7" ry="5" fill="#d9a066"/><ellipse cx="62" cy="64" rx="7" ry="5" fill="#e6c79a"/><ellipse cx="100" cy="62" rx="7" ry="5" fill="#c68642"/>
    <circle cx="36" cy="20" r="2.5" fill="#f55"/>
    <rect x="44" y="88" width="26" height="18" rx="3" fill="#2b2f38" stroke="#14161b" stroke-width="2"/><path d="M61 92 L53 97 L61 102 Z" fill="#fff"/>
    <rect x="90" y="88" width="26" height="18" rx="3" fill="#2b2f38" stroke="#14161b" stroke-width="2"/><path d="M99 92 L107 97 L99 102 Z" fill="#fff"/>` },
  { title: "장부를 확인한다", sub: "", svg: `
    <rect x="18" y="22" width="22" height="72" rx="2" fill="#2f7f86" stroke="#14161b" stroke-width="2.5"/>
    <text x="29" y="44" text-anchor="middle" font-size="9" font-weight="800" fill="#fff">출</text><text x="29" y="56" text-anchor="middle" font-size="9" font-weight="800" fill="#fff">입</text><text x="29" y="68" text-anchor="middle" font-size="9" font-weight="800" fill="#fff">표</text>
    <rect x="10" y="94" width="40" height="6" fill="#8a6a46"/>
    <path d="M84 30 L116 24 L148 30 L148 92 L116 86 L84 92 Z" fill="#efe6c8" stroke="#14161b" stroke-width="2.5"/><path d="M116 24 L116 86" stroke="#14161b" stroke-width="2"/>
    <path d="M90 42 H110 M90 52 H110 M90 62 H110 M90 72 H106 M122 42 H142 M122 52 H142 M122 62 H142 M122 72 H138" stroke="#8a7a55" stroke-width="3"/>
    <path d="M46 56 H80" stroke="#fd6" stroke-width="3"/><path d="M78 50 L84 56 L78 62" fill="none" stroke="#fd6" stroke-width="3"/>` },
  { title: "눌러서 필터링한다", sub: "", svg: `
    <rect x="8" y="8" width="144" height="22" rx="4" fill="#15171f"/>
    <rect x="14" y="12" width="56" height="14" rx="3" fill="#fd6"/><text x="38" y="23" text-anchor="middle" font-size="8.5" font-weight="800" fill="#15171f">동물</text>
    <rect x="76" y="12" width="48" height="14" rx="3" fill="#fd6"/><text x="96" y="23" text-anchor="middle" font-size="8.5" font-weight="800" fill="#15171f">햄스터</text>
    <text x="138" y="23" text-anchor="middle" font-size="8" fill="#cfd">보기</text>
    <path d="M58 36 L102 36 L86 54 L86 66 L74 72 L74 54 Z" fill="#8fd" stroke="#14161b" stroke-width="2"/>
    <rect x="24" y="76" width="112" height="28" fill="#1e2230" stroke="#3a3e50" stroke-width="1.5"/>
    <rect x="24" y="76" width="112" height="9" fill="#2d3142"/>
    <rect x="26" y="87" width="108" height="7" fill="#4a4420"/><rect x="26" y="96" width="108" height="7" fill="#4a4420"/>` },
];

GUIDE.push(
  { title: "수칙대로 행동한다", sub: "수칙 메모를 읽고 맞는 행동을 한다", svg: `
      <rect x="6" y="8" width="148" height="22" rx="3" fill="#efe6c8"/><path d="M14 16 H146 M14 24 H120" stroke="#8a7a55" stroke-width="2.5"/>
      <rect x="6" y="44" width="26" height="44" rx="3" fill="#2f9e5f" stroke="#14161b" stroke-width="2"/><text x="19" y="70" text-anchor="middle" font-size="8.5" font-weight="800" fill="#fff">기록</text>
      <rect x="35" y="44" width="26" height="44" rx="3" fill="#3b82f6" stroke="#14161b" stroke-width="2"/><text x="48" y="70" text-anchor="middle" font-size="8.5" font-weight="800" fill="#fff">방송</text>
      <rect x="64" y="44" width="26" height="44" rx="3" fill="#cf3d3d" stroke="#14161b" stroke-width="2"/><text x="77" y="70" text-anchor="middle" font-size="8.5" font-weight="800" fill="#fff">신고</text>
      <rect x="93" y="44" width="26" height="44" rx="3" fill="#d9a520" stroke="#14161b" stroke-width="2"/><text x="106" y="70" text-anchor="middle" font-size="8.5" font-weight="800" fill="#14161b">불</text>
      <rect x="122" y="44" width="26" height="44" rx="3" fill="#6b7290" stroke="#14161b" stroke-width="2"/><text x="135" y="70" text-anchor="middle" font-size="7.5" font-weight="800" fill="#fff">가만히</text>` },
  { title: "안전도 높게, 피로도 낮게", sub: "졸리면 피로를 쫓는 행동을 한다", svg: `
      <text x="10" y="22" font-size="10" font-weight="800" fill="#cfe">안전도</text>
      <rect x="50" y="13" width="100" height="11" rx="3" fill="#15171f" stroke="#3a3e50"/><rect x="51" y="14" width="70" height="9" rx="2" fill="#3fbf75"/>
      <text x="10" y="44" font-size="10" font-weight="800" fill="#cfe">피로도</text>
      <rect x="50" y="35" width="100" height="11" rx="3" fill="#15171f" stroke="#3a3e50"/><rect x="51" y="36" width="35" height="9" rx="2" fill="#a77be0"/>
      <path d="M62 64 C82 64 82 92 62 92" fill="none" stroke="#14161b" stroke-width="7"/>
      <path d="M22 56 L66 56 L62 102 L28 102 Z" fill="#8f3a31" stroke="#14161b" stroke-width="3"/>
      <circle cx="118" cy="80" r="20" fill="none" stroke="#8fd" stroke-width="3" stroke-dasharray="4 3"/><circle cx="118" cy="80" r="11" fill="#8fd"/>` },
);

function openGuide(onClose) {
  const m = openModal({ title: "근무 안내 · 오늘 밤 22:00 → 01:00", cls: "guide", onClose, pause: true });
  const row = mk("ol", "guide-steps");
  GUIDE.forEach((g, i) => {
    const li = mk("li", "guide-step");
    const fig = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    fig.setAttribute("viewBox", "0 0 160 110");
    fig.setAttribute("role", "img");
    fig.setAttribute("aria-label", g.title);
    fig.innerHTML = g.svg;
    li.append(mk("span", "guide-num", String(i + 1)), fig, mk("b", "", g.title), mk("span", "guide-sub", g.sub));
    row.appendChild(li);
    Pixel.replace(fig, 2.4);                                       // 도트 그림으로
  });
  m.body.appendChild(row);
  m.body.appendChild(mk("p", "guide-note", `맞는 행동이면 안전도 +${CFG.RIGHT}, 틀리면 ${CFG.WRONG}, 30분 안에 처리 못 하면 ${CFG.MISS}. 무엇이 정답이었는지는 근무가 끝난 뒤에 알려 줘요.\n01:00에 안전도 ${CFG.SAFE_GOAL} 이상이면 성공! 피로도가 100이 되거나 안전도가 0이 되면 바로 실패예요.`));
  const a = mk("div", "check-actions end");
  const ok = mk("button", "primary big", "근무 시작 ▶"); ok.type = "button";
  ok.addEventListener("click", () => closeModal());
  a.appendChild(ok);
  m.body.appendChild(a);
  ok.focus();
}

// ---- 근무 종료 · 정산서 ------------------------------------
function finish(success, reason) {
  if (G.over) return;
  G.over = true;
  G.running = false;
  renderClock();
  record();
  clearInterval(ringTimer); ringTimer = null;
  el.phone.classList.remove("ringing");
  G.active.forEach((ev) => G.done.push({ def: ev.def, at: ev.at, missed: true, unfinished: true }));
  G.active = [];
  renderBoard(); renderCams();
  if (success) Sfx.win(); else Sfx.lose();
  setTimeout(() => showSummary(success, reason), success ? 300 : 900);
}

// 안전도 · 피로도 그래프 (22:00 ~ 01:00)
function historySvg() {
  const W = 640, H = 240, L = 40, R = 14, T = 14, B = 44;
  const x = (m) => L + (m / CFG.END) * (W - L - R), y = (v) => T + (1 - v / 100) * (H - T - B);
  const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "안전도와 피로도 변화 그래프" });
  svg.appendChild(svgEl("rect", { x: 0, y: 0, width: W, height: H, fill: "#fff" }));
  [0, 50, 100].forEach((v) => { svg.appendChild(svgEl("line", { x1: L, y1: y(v), x2: W - R, y2: y(v), stroke: "#e4e4e4" })); svg.appendChild(svgEl("text", { x: L - 6, y: y(v) + 4, "text-anchor": "end", "font-size": 11, fill: "#555" }, String(v))); });
  for (let m = 0; m <= CFG.END; m += 30) svg.appendChild(svgEl("text", { x: x(m), y: H - B + 16, "text-anchor": "middle", "font-size": 11, fill: "#555" }, clockText(m)));
  svg.appendChild(svgEl("line", { x1: L, y1: y(CFG.SAFE_GOAL), x2: W - R, y2: y(CFG.SAFE_GOAL), stroke: "#2f9e5f", "stroke-dasharray": "5 4" }));
  svg.appendChild(svgEl("text", { x: W - R, y: y(CFG.SAFE_GOAL) - 4, "text-anchor": "end", "font-size": 10, fill: "#2f9e5f" }, `목표 안전도 ${CFG.SAFE_GOAL}`));
  const pts = [{ min: 0, safety: CFG.SAFE_START, fatigue: CFG.FAT_START }, ...G.history];
  const line = (key, color) => {
    let d = "";
    pts.forEach((p, i) => { d += `${i ? "L" : "M"}${x(p.min).toFixed(1)} ${y(p[key]).toFixed(1)} `; });
    svg.appendChild(svgEl("path", { d, fill: "none", stroke: color, "stroke-width": 2.5 }));
  };
  line("safety", "#2f9e5f");
  line("fatigue", "#8a5cd0");
  G.done.filter((r) => !r.auto).forEach((r) => {                           // 사건 표시
    const c = r.missed ? "#999" : r.correct ? "#2f9e5f" : "#e5484d";
    svg.appendChild(svgEl("circle", { cx: x(r.at), cy: T + 4, r: 4.5, fill: c }));
  });
  [["안전도", "#2f9e5f", 0], ["피로도", "#8a5cd0", 70]].forEach(([t, c, dx]) => {           // 범례 (아래 가운데)
    svg.appendChild(svgEl("rect", { x: W / 2 - 60 + dx, y: H - 6 - 4, width: 14, height: 4, fill: c }));
    svg.appendChild(svgEl("text", { x: W / 2 - 42 + dx, y: H - 4, "font-size": 11, fill: "#333" }, t));
  });
  return svg;
}

function showSummary(success, reason) {
  const m = openModal({ title: success ? "근무 종료 · 성공!" : "근무 종료 · 실패", cls: "summary", pause: true, noClose: true });
  m.body.appendChild(mk("p", "choice-banner " + (success ? "ok" : "bad"),
    reason || (success ? `01:00 근무 완료! 안전도 ${G.safety}로 아파트를 지켜 냈어요.` : `01:00 근무 종료. 안전도 ${G.safety} — 목표(${CFG.SAFE_GOAL})에 못 미쳤어요.`)));
  const cases = G.done.filter((r) => !r.auto);
  const right = cases.filter((r) => r.correct).length, wrong = cases.filter((r) => !r.missed && !r.correct).length, missed = cases.filter((r) => r.missed).length;
  m.body.appendChild(mk("p", "sum-stats", `처리한 사건 ${cases.length}건 · 올바른 판단 ${right} · 아쉬운 판단 ${wrong} · 놓침 ${missed}  |  최종 안전도 ${G.safety} · 피로도 ${G.fatigue}`));

  m.body.appendChild(mk("h3", "", "안전도 · 피로도 그래프"));
  const fig = mk("div", "figure"); const chart = historySvg(); fig.appendChild(chart); m.body.appendChild(fig);
  Pixel.replace(chart, 2);                                         // 그래프 선도 도트로 (글자는 선명하게)

  m.body.appendChild(mk("h3", "", "처리한 사건"));
  const t = mk("table", "summary-table");
  const hr = mk("tr"); ["시각", "사건", "내 판단", "정답", "결과"].forEach((h) => hr.appendChild(mk("th", "", h)));
  t.appendChild(hr);
  G.done.slice().sort((a, b) => a.at - b.at).forEach((r) => {
    const tr = mk("tr", r.auto ? "auto" : r.missed ? "missed" : r.correct ? "" : "wrong");
    const title = r.def.title;
    const cells = r.auto ? [clockText(r.at), title, "—", "—", `피로도 +${CFG.FAT_EVENT}`]
      : [clockText(r.at), title, r.missed ? (r.unfinished ? "처리 못 함" : "놓침") : ACTION_LABEL[r.action], ACTION_LABEL[r.def.answer], r.missed ? `놓침 ${CFG.MISS}` : r.correct ? `✓ +${CFG.RIGHT}` : `✗ ${CFG.WRONG}`];
    cells.forEach((c) => tr.appendChild(mk("td", "", c)));
    t.appendChild(tr);
  });
  m.body.appendChild(t);

  m.body.appendChild(mk("h3", "", "사건별 정답 해설"));
  G.done.filter((r) => !r.auto).sort((a, b) => a.at - b.at).forEach((r) => {
    const box = mk("div", "code-pair");
    const mine = r.missed ? (r.unfinished ? "처리 못 함" : "놓침") : ACTION_LABEL[r.action];
    box.append(mk("p", "", `${clockText(r.at)} ${r.def.title} — 내 행동: ${mine} / 정답: ${ACTION_LABEL[r.def.answer]}`), mk("p", "result-why", r.def.why), mk("p", "hint", "이렇게 필터링하면 근거가 보여요: " + r.def.lens));
    if (r.lenses && r.lenses.length) r.lenses.forEach((l) => box.append(mk("p", "hint", "내가 쓴 필터링: " + l.sentence), mk("pre", "code-block", l.code)));
    m.body.appendChild(box);
  });

  m.body.appendChild(mk("h3", "", "오늘 밤 쓴 필터링 코드 모음"));
  const codes = uniqueLenses(G.lenses);
  if (!codes.length) m.body.appendChild(mk("p", "hint", "쓴 필터링이 없어요."));
  codes.forEach((l) => { const box = mk("div", "code-pair"); box.append(mk("p", "", l.sentence), mk("pre", "code-block", l.code)); m.body.appendChild(box); });

  const course = mk("div", "course");
  course.appendChild(mk("h2", "", "이 분석, 직접 코드로 해 보고 싶다면"));
  course.appendChild(mk("p", "", COURSE.blurb));
  const link = mk("a", "course-link", `${COURSE.name} 강좌 보기 ↗`); link.href = COURSE.url; link.target = "_blank"; link.rel = "noopener";
  course.appendChild(link);
  m.body.appendChild(course);

  const a = mk("div", "check-actions end");
  const again = mk("button", "primary big", "다시 근무하기 ↻"); again.type = "button";
  again.addEventListener("click", () => { closeModal(); start(); });
  a.appendChild(again);
  m.body.appendChild(a);
  again.focus({ preventScroll: true });
  m.body.scrollTop = 0;
}

// ---- 시작 · 다시 시작 --------------------------------------
let tickTimer = null;
function start() {
  if (G) G.done.concat(G.active).forEach((r) => CctvView.removeActor(r.def.id));
  G = fresh();
  Ledger.reset();
  Inv.reset();
  clearInterval(ringTimer); ringTimer = null;
  el.phone.classList.remove("ringing");
  setCam("1F");
  renderMeters(); renderClock(); renderCams();
  G.running = true;
  G.last = performance.now();
  clearInterval(tickTimer);
  tickTimer = setInterval(tick, 100);
  openGuide(() => { if (G && !G.over) openRules(null, true); });
}

// 시작 화면 → 근무 시작. 첫 클릭이라 여기서 소리도 켠다.
function begin() {
  el.intro.classList.add("hidden");
  el.game.classList.remove("hidden");
  Sfx.unlock();
  Sfx.click();
  CctvView.fit();
  start();
}

function toggleMute() {
  const muted = Sfx.toggleMute();
  el.btnMute.textContent = muted ? "소리 꺼짐" : "소리 켜짐";
  el.btnMute.setAttribute("aria-pressed", String(muted));
}

// ---- 이벤트 / 시작 ----------------------------------------
$("book-entry").addEventListener("click", () => Inv.openBook("entry"));
el.phone.addEventListener("click", () => {
  if (!G || !G.running) return;
  if (G.active.some((x) => x.status === "ring")) answerPhone(); else doAction("report");     // 울리지 않을 때 누르면 신고
});
$("act-record").addEventListener("click", () => doAction("record"));
$("act-broadcast").addEventListener("click", () => doAction("broadcast"));
$("act-light").addEventListener("click", () => { lightsOut(); doAction("light"); });

// 불 끄기: 화면 전체가 1.5초 어두워졌다 돌아온다 (그동안 시계도 멈춘다)
let blackout = false;
function lightsOut() {
  if (!G || !G.running || G.over || modal || blackout) return;
  blackout = true; G.paused += 1;
  const d = mk("div", "blackout"); document.body.appendChild(d);
  setTimeout(() => { d.remove(); G.paused = Math.max(0, G.paused - 1); blackout = false; Sfx.click(); }, 1500);
}
$("act-nothing").addEventListener("click", () => doAction("nothing"));
$("rules-note").addEventListener("click", () => { if (G && G.running && !G.over && !modal) { Sfx.open(); openRules(); } });
el.mug.addEventListener("click", coffee);
el.ramen.addEventListener("click", ramen);
el.nap.addEventListener("click", nap);
$("btn-start").addEventListener("click", begin);
el.btnMute.addEventListener("click", toggleMute);
Inv.onLens = (l) => { if (G && G.running) G.lenses.push(Object.assign({ min: G.min }, l)); };
setupView();

// 책상 위 장비(장식): 기계식 키보드와 유선 마우스. 어둡고 녹슨 금속 느낌으로 직접 그린다.
(function drawGear() {
  const NS = "http://www.w3.org/2000/svg";
  const el_ = (tag, attrs, parent) => { const n = document.createElementNS(NS, tag); Object.entries(attrs).forEach(([k, v]) => n.setAttribute(k, v)); if (parent) parent.appendChild(n); return n; };
  let seed = 20261118;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };

  // ----- 키보드 -----
  const kb = document.getElementById("kb");
  if (kb) {
    const U = 31, KH = 22, PAD = 12;
    const defs = el_("defs", {}, kb);
    const grad = el_("linearGradient", { id: "kb-case", x1: 0, y1: 0, x2: 0, y2: 1 }, defs);
    el_("stop", { offset: "0", "stop-color": "#2b2520" }, grad); el_("stop", { offset: "1", "stop-color": "#15120f" }, grad);
    el_("rect", { x: 2, y: 2, width: 486, height: 172, rx: 11, fill: "url(#kb-case)", stroke: "#5a3a22", "stroke-width": 3 }, kb);
    el_("rect", { x: 8, y: 8, width: 474, height: 160, rx: 8, fill: "#1b1713", stroke: "#0d0b09", "stroke-width": 2 }, kb);   // 스위치 플레이트
    [[10, 10], [480, 10], [10, 166], [480, 166]].forEach(([x, y]) => { el_("circle", { cx: x, cy: y, r: 2.4, fill: "#7a4a2a" }, kb); });   // 나사
    const rows = [
      [[1], [1, "gap"], [1, 1, 1, 1], [0.5, "gap"], [1, 1, 1, 1], [0.5, "gap"], [1, 1, 1, 1]],
      [[1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1], [2]],
      [[1.5], [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1], [1.5]],
      [[1.75], [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1], [2.25]],
      [[2.25], [1, 1, 1, 1, 1, 1, 1, 1, 1, 1], [2.75]],
      [[1.25, 1.25, 1.25], [6.25], [1.25, 1.25, 1.25, 1.25]],
    ];
    // 위 배열을 단순한 폭 목록으로 펴 준다 (gap 표시는 빈칸)
    const flat = rows.map((r) => {
      const out = [];
      r.flat().forEach((v) => { out.push(v); });
      return out.filter((v) => v !== "gap");
    });
    const gapAfter = { 0: [0, 0, 0, 0, 0, 0] };   // (함수키 줄은 아래에서 따로 간격을 준다)
    const accent = new Set(["0:0", "1:13", "3:12", "4:11", "5:3"]);   // 녹이 많이 슨 포인트 키 (Esc · Backspace · Enter · 오른쪽 Shift · 스페이스)
    const keyLayout = [];
    // 함수키 줄
    let x = PAD;
    keyLayout.push([[x, 1]]); x += U * 2;
    for (let g = 0; g < 3; g++) { for (let i = 0; i < 4; i++) { keyLayout[0].push([x, 1]); x += U; } x += U * 0.5; }
    // 나머지 줄
    for (let r = 1; r < 6; r++) {
      x = PAD; keyLayout.push([]);
      flat[r].forEach((w) => { keyLayout[r].push([x, w]); x += U * w; });
    }
    const caps = el_("g", {}, kb);
    keyLayout.forEach((row, r) => {
      const y = 15 + r * 25 + (r > 0 ? 5 : 0);
      row.forEach(([kx, w], c) => {
        const wk = w * U - 3, hot = accent.has(`${r}:${c}`);
        el_("rect", { x: kx, y, width: wk, height: KH, rx: 3.5, fill: hot ? "#2a140a" : "#120f0c" }, caps);                    // 키캡 옆면
        el_("rect", { x: kx + 1.5, y: y + 0.5, width: wk - 3, height: KH - 5, rx: 3, fill: hot ? "#5a2f17" : "#2f2923", stroke: hot ? "#7a4120" : "#443a30", "stroke-width": 1 }, caps);   // 윗면
        el_("rect", { x: kx + 4, y: y + 3, width: wk - 8, height: 3, rx: 1.5, fill: "#fff", opacity: 0.06 }, caps);            // 윗면 반사
        // 녹 얼룩
        if (hot || rnd() < 0.34) {
          const rx = 2 + rnd() * (wk / 3.2), ry = 1.5 + rnd() * 4;
          el_("ellipse", { cx: kx + 4 + rnd() * (wk - 8), cy: y + 4 + rnd() * 8, rx, ry, fill: rnd() < 0.7 ? "#a0582a" : "#7a3a1a", opacity: (hot ? 0.5 : 0.18 + rnd() * 0.22).toFixed(2) }, caps);
        }
        if (rnd() < 0.08) el_("line", { x1: kx + 5, y1: y + 12, x2: kx + 5 + wk * 0.45, y2: y + 6, stroke: "#8a8070", "stroke-width": 0.8, opacity: 0.35 }, caps);   // 긁힌 자국
      });
    });
    // 케이스 모서리의 녹물 자국
    el_("path", { d: "M2 90 C14 96 12 120 4 150", fill: "none", stroke: "#8a4b22", "stroke-width": 5, opacity: 0.35, "stroke-linecap": "round" }, kb);
    el_("path", { d: "M488 20 C476 30 480 60 486 78", fill: "none", stroke: "#8a4b22", "stroke-width": 4, opacity: 0.3, "stroke-linecap": "round" }, kb);
  }

  // ----- 마우스 (유선) -----
  const ms = document.getElementById("ms");
  if (ms) {
    const defs = el_("defs", {}, ms);
    const g = el_("linearGradient", { id: "ms-body", x1: 0, y1: 0, x2: 1, y2: 1 }, defs);
    el_("stop", { offset: "0", "stop-color": "#352d26" }, g); el_("stop", { offset: "1", "stop-color": "#171310" }, g);
    el_("path", { d: "M50 42 C50 22 70 24 70 4", fill: "none", stroke: "#15120f", "stroke-width": 4.5, "stroke-linecap": "round" }, ms);          // 케이블
    el_("path", { d: "M50 42 C50 22 70 24 70 4", fill: "none", stroke: "#4a4036", "stroke-width": 4.5, "stroke-dasharray": "2.5 3.5", "stroke-linecap": "round" }, ms);   // 꼬아 짠 겉감
    const body = "M16 86 C16 54 32 44 50 44 C68 44 84 54 84 86 L84 130 C84 154 68 166 50 166 C32 166 16 154 16 130 Z";
    el_("path", { d: body, fill: "url(#ms-body)", stroke: "#5a3a22", "stroke-width": 3 }, ms);
    el_("path", { d: "M50 44 L50 100", stroke: "#0d0b09", "stroke-width": 2.5 }, ms);                         // 좌우 버튼 틈
    el_("path", { d: "M17 100 C34 106 66 106 83 100", fill: "none", stroke: "#0d0b09", "stroke-width": 2.5 }, ms);
    el_("rect", { x: 44, y: 58, width: 12, height: 26, rx: 5, fill: "#241d17", stroke: "#6b4a2a", "stroke-width": 1.5 }, ms);   // 휠
    for (let i = 0; i < 5; i++) el_("line", { x1: 45, y1: 62 + i * 5, x2: 55, y2: 62 + i * 5, stroke: "#8a4b22", "stroke-width": 1 }, ms);
    el_("rect", { x: 12, y: 112, width: 6, height: 18, rx: 2.5, fill: "#241d17", stroke: "#5a3a22", "stroke-width": 1.5 }, ms);   // 옆 버튼
    [[30, 120, 9, 5, 0.42], [68, 140, 8, 6, 0.36], [38, 70, 7, 4, 0.3], [62, 92, 6, 4, 0.34]].forEach(([cx, cy, rx, ry, o]) => el_("ellipse", { cx, cy, rx, ry, fill: "#a0582a", opacity: o }, ms));   // 녹
    el_("path", { d: "M28 150 C40 158 60 158 72 150", fill: "none", stroke: "#8a4b22", "stroke-width": 3, opacity: 0.4, "stroke-linecap": "round" }, ms);
    el_("path", { d: "M22 66 L38 50", stroke: "#fff", "stroke-width": 2, opacity: 0.07, "stroke-linecap": "round" }, ms);          // 윗면 반사
  }
})();

// 책상 위 그림을 모두 도트 그래픽으로 바꾼다 (글자는 그대로)
[["#kb", 3.2], ["#ms", 3], [".frame", 3.2], [".mug", 3.4], [".nap", 3.4], [".ramen", 3.4], [".pencil", 2.4], [".mic", 2], ["#phone svg", 1.7]].forEach(([sel, u]) => Pixel.replace(document.querySelector(sel), u));

CctvView.init(el.cctv);
CctvView.onScare = jumpScare;
scheduleGlitch();
