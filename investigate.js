// ============================================================
// investigate.js — 장부 조사 (출입표)
//   책을 열고, 드롭다운으로 필터링 문장을 골라 기록을 걸러 본다.
//   왼쪽은 책(동물 증명사진 + 포스트잇), 오른쪽은 필터에 맞는 포스트잇만 떼어 붙인 코르크 보드.
//   맨 아래 고급 모드에서는 pandas 코드를 직접 써서 실행할 수 있다 (advanced.js).
//   필터링을 하나 쓸 때마다 Inv.onLens 로 game.js 에 알린다 (사건 판단 조건 · 정산서 코드 모음).
// game.js 의 mk / $ / openModal 을 쓴다.
// ============================================================

const Inv = (() => {
  const NUMERIC = ["소리"];                       // 숫자 열
  const ORDERED = ["호수", "출입시간", "배달도착날짜", "배달주문날짜"];   // 순서가 있는 글자 열 (크기 비교 가능)
  const GROUP_COLS = ["위치", "빛감지", "소리"];   // 묶어서 세기에서 고를 수 있는 열 (동물은 늘 먼저 묶는다)
  const ALL = "전체";            // 묶어서 세기에서 동물 전체를 뜻하는 보기
  const NULL = "비어 있음";      // 드롭다운에서 빈 값(NaN)을 뜻하는 보기

  let drafts = {};               // 장부마다 마지막으로 쓰던 필터링 문장 (창을 닫았다 열어도 남는다)
  let onLens = null;             // 필터링을 하나 쓸 때마다 game.js 에 알린다

  // ---------- 받침에 맞는 조사 ----------
  function hasBatchim(word) {
    const m = String(word).match(/[가-힣0-9A-Za-z](?=[^가-힣0-9A-Za-z]*$)/);
    if (!m) return true;
    const ch = m[0];
    if (/[0-9]/.test(ch)) return "013678".includes(ch);
    if (/[A-Za-z]/.test(ch)) return /[lmnrLMNR]/.test(ch);
    return (ch.charCodeAt(0) - 0xac00) % 28 !== 0;
  }
  const isRieul = (word) => { const m = String(word).match(/[가-힣](?=[^가-힣]*$)/); return m && (m[0].charCodeAt(0) - 0xac00) % 28 === 8; };
  function josa(word, marker) {
    const b = hasBatchim(word);
    return { "(이)가": b ? "이" : "가", "(을)를": b ? "을" : "를", "(은)는": b ? "은" : "는", "(과)와": b ? "과" : "와",
      "(으)로": b && !isRieul(word) ? "으로" : "로" }[marker];
  }

  // ---------- 고르기 칩 ----------
  // items: [{ value, label, thumb? }] (thumb 가 있으면 동물 썸네일 칩), current: 지금 고른 value. 같은 칩을 다시 누르면 선택 해제
  // shortcut: 값이 14개를 넘으면(출입시간) 칩이 너무 길어져 예전 <select> 로 대신한다
  function dropdown(items, current, placeholder, onPick, cls) {
    if (items.length > 14) return selectDropdown(items, current, placeholder, onPick, cls);
    const box = mk("span", "pickchips " + (cls || ""));
    if (!items.length) { box.appendChild(mk("span", "pc-none", placeholder || "—")); return box; }
    items.forEach((it) => {
      const on = current !== undefined && current !== null && it.value === current;
      const b = mk("button", "pickchip" + (on ? " on" : "") + (it.thumb !== undefined ? " thumb" : ""));
      b.type = "button"; b.title = it.label; b.setAttribute("aria-pressed", on ? "true" : "false");
      if (it.thumb !== undefined) { const im = mk("span", "pc-img"); im.innerHTML = portraitPx(it.thumb); b.appendChild(im); }
      b.appendChild(mk("span", "pc-name", it.label));
      b.addEventListener("click", () => onPick(on ? null : it.value));
      box.appendChild(b);
    });
    return box;
  }
  function selectDropdown(items, current, placeholder, onPick, cls) {
    const sel = mk("select", "dd " + (cls || ""));
    const ph = mk("option", "", placeholder); ph.value = "";
    sel.appendChild(ph);
    let found = false;
    items.forEach((it, i) => {
      const o = mk("option", "", it.label); o.value = String(i);
      if (current !== undefined && current !== null && it.value === current) { o.selected = true; found = true; }
      sel.appendChild(o);
    });
    if (!found) ph.selected = true;
    sel.classList.toggle("empty", !found);
    sel.addEventListener("change", () => onPick(sel.value === "" ? null : items[Number(sel.value)].value));
    return sel;
  }
  const asItems = (list) => list.map((v) => ({ value: v, label: String(v) }));

  // ---------- 렌즈: 계산 ----------
  const isNum = (col) => NUMERIC.includes(col);
  const condReady = (c) => c.col && c.val !== null && c.val !== undefined;
  const isNull = (v) => v === null || v === undefined;

  function testCond(r, c) {
    const a = r[c.col];
    if (c.val === NULL) return isNull(a) === (c.op === "eq");
    if (isNull(a)) return c.op === "ne";                           // pandas: NaN 은 어떤 값과도 같지 않다
    const x = isNum(c.col) ? Number(a) : String(a), y = isNum(c.col) ? Number(c.val) : String(c.val);
    return { eq: x === y, ne: x !== y, gt: x > y, lt: x < y }[c.op];
  }

  function runLens(table, L) {
    const rows = table.rows;
    switch (L.type) {
      case "cmp": {
        const conds = L.conds.filter(condReady);
        if (!conds.length) return { kind: "rows", rows, idle: true };
        return { kind: "rows", rows: rows.filter((r) => (L.join === "or" ? conds.some((c) => testCond(r, c)) : conds.every((c) => testCond(r, c)))) };
      }
      case "unique":
        if (!L.col) return { kind: "rows", rows, idle: true };
        return { kind: "values", col: L.col, values: [...new Set(rows.map((r) => r[L.col]))] };
      case "null":
        if (!L.col) return { kind: "rows", rows, idle: true };
        return { kind: "rows", rows: rows.filter((r) => isNull(r[L.col]) === (L.mode === "null")) };
      case "isin": {
        const vals = L.vals.filter((v) => v !== null && v !== undefined);
        if (!L.col || !vals.length) return { kind: "rows", rows, idle: true };
        const set = new Set(vals.map(String));
        return { kind: "rows", rows: rows.filter((r) => !isNull(r[L.col]) && set.has(String(r[L.col]))) };
      }
      case "group": {                                                   // 고른 동물만, 위치 · 빛감지 · 소리 중 하나로 묶어서 세기
        if (!L.col || !L.animal) return { kind: "rows", rows, idle: true };
        const m = new Map();
        rows.forEach((r) => { if ((L.animal === ALL || r["동물"] === L.animal) && !isNull(r[L.col])) m.set(r[L.col], (m.get(r[L.col]) || 0) + 1); });   // pandas 처럼 빈 값 묶음은 뺀다
        const cmp = (x, y) => (typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "ko", { numeric: true }));
        return { kind: "series", cols: [L.col], items: [...m.entries()].sort((a, b) => cmp(a[0], b[0])) };
      }
      case "stat": {
        if (!L.col) return { kind: "rows", rows, idle: true };
        const w = L.where || {};
        const picked = w.col && w.val !== null && w.val !== undefined ? rows.filter((r) => testCond(r, { col: w.col, op: "eq", val: w.val })) : rows;
        const vals = picked.map((r) => r[L.col]).filter((v) => !isNull(v));
        if ((L.fn === "mean" || L.fn === "sum") && !isNum(L.col)) return { kind: "msg", text: "평균과 합은 숫자 열(소리)에서만 구할 수 있어요." };
        if (!vals.length) return { kind: "msg", text: "조건에 맞는 값이 없어요." };
        let v;
        if (L.fn === "max") v = vals.reduce((a, b) => (isNum(L.col) ? (Number(b) > Number(a) ? b : a) : (b > a ? b : a)));
        if (L.fn === "min") v = vals.reduce((a, b) => (isNum(L.col) ? (Number(b) < Number(a) ? b : a) : (b < a ? b : a)));
        if (L.fn === "sum") v = vals.reduce((a, b) => a + Number(b), 0);
        if (L.fn === "mean") v = Math.round((vals.reduce((a, b) => a + Number(b), 0) / vals.length) * 10) / 10;
        return { kind: "stat", col: L.col, fn: L.fn, value: v };
      }
    }
    return { kind: "rows", rows, idle: true };
  }

  // ---------- 렌즈: 말과 코드 ----------
  const OP_WORD = { eq: "같은", ne: "다른", gt: "보다 큰", lt: "보다 작은" };
  const OP_CODE = { eq: "==", ne: "!=", gt: ">", lt: "<" };
  const FN_WORD = { max: "가장 큰", min: "가장 작은", mean: "평균", sum: "합" };

  function condText(c) {
    const col = c.col || "[열]", val = c.val === null || c.val === undefined ? "[값]" : String(c.val);
    const cj = c.col ? josa(col, "(이)가") : "이(가)";
    if (c.val === NULL) return `${col}${cj} ${c.op === "eq" ? "비어 있는" : "채워진"}`;
    if (c.op === "gt" || c.op === "lt") return `${col}${cj} ${val} ${OP_WORD[c.op]}`;
    return `${col}${cj} ${val}${condReady(c) ? josa(val, "(과)와") : "와(과)"} ${OP_WORD[c.op]}`;
  }

  function lensSentence(table, L) {
    const T = table.title;
    switch (L.type) {
      case "cmp": {
        const conds = L.conds.filter(condReady);
        const parts = (conds.length ? conds : L.conds).map(condText);
        return `${T}에서 ${parts.join(L.join === "or" ? " 이거나 " : " 이고 ")} 내용만 보기`;
      }
      case "unique": return `${T}의 ${L.col}에 어떤 값들이 있는지 모아 보기`;
      case "null": return `${T}에서 ${L.col}${josa(L.col, "(이)가")} ${L.mode === "null" ? "비어 있는" : "채워진"} 내용만 보기`;
      case "isin": return `${T}에서 ${L.col}${josa(L.col, "(이)가")} ${L.vals.join(", ")} 중 하나인 내용만 보기`;
      case "group": return L.animal === ALL ? `${T} 전체를 ${L.col}별로 묶어서 세기` : `${T}에서 동물이 ${L.animal}인 내용을 ${L.col}별로 묶어서 세기`;
      case "stat": {
        const w = L.where || {};
        return w.col && w.val !== null && w.val !== undefined
          ? `${T}에서 ${w.col}${josa(w.col, "(이)가")} ${w.val}인 내용의 ${L.col}에서 ${FN_WORD[L.fn]} 값 찾기`
          : `${T}의 ${L.col}에서 ${FN_WORD[L.fn]} 값 찾기`;
      }
    }
    return "";
  }

  const lit = (col, v) => (isNum(col) ? String(Number(v)) : `'${v}'`);
  function condCode(df, c) {
    if (c.val === NULL) return `${df}['${c.col}'].${c.op === "eq" ? "isnull" : "notnull"}()`;
    return `${df}['${c.col}'] ${OP_CODE[c.op]} ${lit(c.col, c.val)}`;
  }

  function lensCode(table, L) {
    const df = table.varName;
    switch (L.type) {
      case "cmp": {
        const conds = L.conds.filter(condReady);
        if (!conds.length) return df;
        if (conds.length === 1) return `${df}[ ${condCode(df, conds[0])} ]`;
        return `${df}[ ${conds.map((c) => `(${condCode(df, c)})`).join(L.join === "or" ? " | " : " & ")} ]`;
      }
      case "unique": return L.col ? `${df}['${L.col}'].unique()` : df;
      case "null": return L.col ? `${df}[ ${df}['${L.col}'].${L.mode === "null" ? "isnull" : "notnull"}() ]` : df;
      case "isin": {
        const vals = L.vals.filter((v) => v !== null && v !== undefined);
        return L.col && vals.length ? `${df}[ ${df}['${L.col}'].isin([${vals.map((v) => lit(L.col, v)).join(", ")}]) ]` : df;
      }
      case "group": return !L.col || !L.animal ? df : L.animal === ALL ? `${df}.groupby('${L.col}').size()` : `${df}[ ${condCode(df, { col: "동물", op: "eq", val: L.animal })} ].groupby('${L.col}').size()`;
      case "stat": {
        if (!L.col) return df;
        const w = L.where || {};
        const base = w.col && w.val !== null && w.val !== undefined ? `${df}[ ${condCode(df, { col: w.col, op: "eq", val: w.val })} ]` : df;
        return `${base}['${L.col}'].${L.fn}()`;
      }
    }
    return df;
  }

  const TYPE_EXPLAIN = {
    cmp: [["df['열'] == 값", "열의 값이 같은지 줄마다 검사해요. 다르면 !=, 크거나 같으면 >=, 작거나 같으면 <= 예요."],
          ["(조건1) & (조건2)", "& 는 '이고', | 는 '이거나'예요. 조건마다 괄호로 묶어요."],
          ["df[ 검사 ]", "검사를 통과한 줄만 남겨요. 이게 필터링 조건이예요."]],
    unique: [[".unique()", "같은 값은 한 번만, 어떤 값들이 있는지 목록으로 보여 줘요."]],
    null: [[".isnull() / .notnull()", "칸이 비어 있으면(NaN) 참 / 값이 있으면 참이에요. 빈 줄을 지우는 .dropna()도 있지만, 지우면 단서도 사라져요."]],
    isin: [[".isin([값, 값])", "목록 안에 들어 있는 값이면 참이에요."]],
    group: [[".groupby('열')", "같은 값끼리 묶어요."], [".size()", "묶음마다 줄 수를 세요."]],
    stat: [["df[ 조건 ]['열'].min()", "조건에 맞는 줄만 남긴 뒤, 그 열에서 가장 작은 값을 구해요."],
           [".max() / .min()", "가장 큰 값 / 가장 작은 값이에요. 시각에서는 가장 늦은 / 가장 이른 때예요."], [".mean() / .sum()", "평균 / 합이에요. 숫자 열(소리)에서 써요."]],
  };

  // ---------- 표 그리기 (렌즈 결과 · 고급 모드 공용) ----------
  const fmt = (v) => (isNull(v) ? "NaN" : typeof v === "boolean" ? (v ? "True" : "False")
    : typeof v === "number" && !Number.isInteger(v) ? String(Math.round(v * 10000) / 10000) : String(v));
  function rowsTable(columns, rows, withIndex) {
    const t = mk("table", "data-table");
    const trh = mk("tr");
    if (withIndex) trh.appendChild(mk("th", "idx", ""));
    columns.forEach((c) => trh.appendChild(mk("th", "", c)));
    const thead = mk("thead"); thead.appendChild(trh); t.appendChild(thead);
    const tb = mk("tbody");
    rows.forEach((r) => {
      const tr = mk("tr");
      if (withIndex) tr.appendChild(mk("td", "idx", String(r.__i ?? "")));
      columns.forEach((c) => {
        const v = r[c];
        tr.appendChild(mk("td", isNull(v) ? "na" : c === "빛감지" && v === "On" ? "light-on" : "", fmt(v)));
      });
      tb.appendChild(tr);
    });
    t.appendChild(tb);
    return t;
  }
  function pairTable(head, items) {
    const t = mk("table", "data-table pair");
    const trh = mk("tr"); head.forEach((h) => trh.appendChild(mk("th", "", h)));
    const thead = mk("thead"); thead.appendChild(trh); t.appendChild(thead);
    const tb = mk("tbody");
    items.forEach(([k, v]) => { const tr = mk("tr"); tr.append(mk("td", k === "NaN" ? "na" : "", fmt(k)), mk("td", v === "NaN" ? "na" : "", fmt(v))); tb.appendChild(tr); });
    t.appendChild(tb);
    return t;
  }
  function inkTable(head, rows) {                                         // 열이 여러 개인 결과표 (값 칸은 모두 글자로 보여 준다)
    const t = mk("table", "data-table pair");
    const trh = mk("tr"); head.forEach((h) => trh.appendChild(mk("th", "", h)));
    const thead = mk("thead"); thead.appendChild(trh); t.appendChild(thead);
    const tb = mk("tbody");
    rows.forEach((r) => { const tr = mk("tr"); r.forEach((c) => tr.appendChild(mk("td", c === "NaN" ? "na" : "", fmt(c)))); tb.appendChild(tr); });
    t.appendChild(tb);
    return t;
  }
  function chips(values) {
    const list = mk("div", "value-list big");
    values.forEach((v) => list.appendChild(mk("span", "chip" + (isNull(v) ? " na" : ""), fmt(v))));
    return list;
  }

  // 눈금 그래프 (종이 위 잉크 색): 가로 x = 묶은 값, 세로 y = 줄 수. 시리즈가 둘 이상이면 같은 x 에서 나란히 그린다
  const INK_COLORS = ["#b8432f", "#2f6fa8", "#3f8f55", "#c98a14", "#7a4aa8", "#1f8a86", "#8a6a46", "#c2557a", "#4a5568"];
  function gridChart(xs, series, xLabel, yLabel) {
    const W = 720, H = 330, L = 56, R = 14, T = 14, B = 78;
    const maxV = Math.max(1, ...series.flatMap((s) => xs.map((x) => s.get(x) || 0)));
    const step = Math.max(1, Math.ceil(maxV / 6)), top = Math.ceil(maxV / step) * step;
    const pw = W - L - R, ph = H - T - B;
    const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, class: "grid-chart", role: "img", "aria-label": `${xLabel}별 ${yLabel} 막대그래프` });
    const Y = (v) => T + ph - (v / top) * ph;
    for (let v = 0; v <= top; v += step) {
      svg.appendChild(svgEl("line", { x1: L, x2: W - R, y1: Y(v), y2: Y(v), stroke: v === 0 ? "#2a241a" : "#cdbf96", "stroke-width": v === 0 ? 2 : 1 }));
      svg.appendChild(svgEl("text", { x: L - 8, y: Y(v) + 4, "text-anchor": "end", "font-size": 12, fill: "#2a241a" }, String(v)));
    }
    svg.appendChild(svgEl("line", { x1: L, x2: L, y1: T, y2: T + ph, stroke: "#2a241a", "stroke-width": 2 }));
    const gw = pw / xs.length, bw = Math.min(46, (gw * 0.78) / series.length);
    const tilt = xs.length > 12 || xs.some((x) => String(x).length > 3);
    xs.forEach((x, i) => {
      const cx = L + gw * (i + 0.5), x0 = cx - (bw * series.length) / 2;
      series.forEach((s, k) => {
        const v = s.get(x) || 0; if (!v) return;
        svg.appendChild(svgEl("rect", { x: x0 + bw * k, y: Y(v), width: Math.max(2, bw - 2), height: T + ph - Y(v), fill: s.color, stroke: "#2a241a", "stroke-width": 1.5 }));
        svg.appendChild(svgEl("text", { x: x0 + bw * k + bw / 2 - 1, y: Y(v) - 4, "text-anchor": "middle", "font-size": 11, "font-weight": 700, fill: "#2a241a" }, String(v)));
      });
      const lab = svgEl("text", { x: cx, y: T + ph + 16, "text-anchor": tilt ? "end" : "middle", "font-size": 12, fill: "#2a241a" }, fmt(x));
      if (tilt) lab.setAttribute("transform", `rotate(-30 ${cx} ${T + ph + 16})`);
      svg.appendChild(lab);
    });
    svg.appendChild(svgEl("text", { x: L + pw / 2, y: H - 6, "text-anchor": "middle", "font-size": 13, "font-weight": 800, fill: "#2a241a" }, xLabel));
    svg.appendChild(svgEl("text", { x: 14, y: T + ph / 2, "text-anchor": "middle", "font-size": 13, "font-weight": 800, fill: "#2a241a", transform: `rotate(-90 14 ${T + ph / 2})` }, yLabel));
    const box = mk("div", "chart-box");
    box.appendChild(svg);
    if (series.length > 1) {
      const lg = mk("div", "chart-legend");
      series.forEach((s) => { const c = mk("span", "lg-item"); const sw = mk("i", "lg-sw"); sw.style.background = s.color; c.append(sw, s.name); lg.appendChild(c); });
      box.appendChild(lg);
    }
    return box;
  }
  // [[이름표, 값]] 에서 그래프 재료를 만든다. 이름표가 (동물, 값) 튜플이면 동물마다 한 시리즈
  function chartOf(pairs, xLabel, yLabel, fill) {
    if (fill && pairs.length && pairs.every(([k]) => typeof k === "number")) {                  // 숫자 열(소리): 빈 값도 0 으로 보여 튀는 값이 떨어져 보이게
      const have = new Map(pairs), lo = Math.min(...have.keys()), hi = Math.max(...have.keys());
      pairs = []; for (let v = lo; v <= hi; v++) pairs.push([v, have.get(v) || 0]);
    }
    const isTup = pairs.length && pairs[0][0] && pairs[0][0].__t === "tuple" || Array.isArray(pairs[0] && pairs[0][0]);
    if (!isTup) return gridChart(pairs.map(([k]) => k), [Object.assign(new Map(pairs), { name: yLabel, color: INK_COLORS[0] })], xLabel, yLabel);
    const parts = (k) => (Array.isArray(k) ? k : k.items);
    const xs = [], names = [];
    pairs.forEach(([k]) => { const [a, x] = parts(k); if (!names.includes(a)) names.push(a); if (!xs.some((v) => v === x)) xs.push(x); });
    const series = names.map((n, i) => { const m = new Map(); pairs.forEach(([k, v]) => { const [a, x] = parts(k); if (a === n) m.set(x, v); }); return Object.assign(m, { name: n, color: INK_COLORS[i % INK_COLORS.length] }); });
    return gridChart(xs, series, xLabel, yLabel);
  }

  // ---------- 책 창: 렌즈 문장(드롭다운) + 표 + 고급 모드 ----------
  function columnValues(table, col) {
    const vals = [...new Set(table.rows.map((r) => r[col]).filter((v) => !isNull(v)))];
    vals.sort(isNum(col) ? (a, b) => a - b : (a, b) => String(a).localeCompare(String(b), "ko", { numeric: true }));
    const items = asItems(vals);
    if (col === "동물") items.forEach((it) => { it.thumb = it.value; });
    if (table.rows.some((r) => isNull(r[col]))) items.push({ value: NULL, label: "비어 있음", ...(col === "동물" ? { thumb: "" } : {}) });
    return items;
  }

  // ---------- 책 페이지: 동물 증명사진 1장 + 기록 한 줄 = 포스트잇 한 장 ----------
  const POSTIT = {
    entry: { main: "출입시간", rest: ["위치", "빛감지", "소리"] },
  };
  // 같은 주민(who)의 줄끼리 한 페이지로. 미등록은 호수별로 한 페이지. 순서는 주민 명부 순, 미등록은 맨 뒤
  function pagesOf(rows) {
    const map = new Map();
    RESIDENTS.forEach((x) => map.set(x.key, { who: x.key, first: { 호수: x.room, 동물: x.animal }, rows: [] }));   // 기록이 아직 없어도 주민 페이지는 처음부터 있다
    rows.forEach((r) => {
      const key = r.who || "?" + (r.호수 ?? "") + (r.동물 ?? "");
      if (!map.has(key)) map.set(key, { who: r.who, first: r, rows: [] });
      map.get(key).rows.push(r);
    });
    if (![...map.keys()].some((k) => k[0] === "?")) map.set("?", { who: null, first: {}, rows: [] });   // NaN 페이지는 늘 맨 뒤에 있다(기록이 없어도)
    const order = (p) => (p.who ? RESIDENTS.findIndex((x) => x.key === p.who) : 999);
    return [...map.values()].sort((a, b) => order(a) - order(b));
  }

  // taken: 필터에 맞는 줄(id). null 이면 필터 없음. 안 맞는 줄은 흐리게
  function pageEl(table, pg, no, taken) {
    const spec = POSTIT[table.key];
    const dim = taken && !pg.rows.some((r) => taken.has(r.id));      // 필터에 맞는 줄이 없는 페이지는 흐리게
    const page = mk("article", "book-page" + (pg.who ? "" : " unknown") + (dim ? " dim" : ""));
    const head = mk("div", "page-head");
    const photo = mk("div", "id-photo");
    photo.innerHTML = portraitPx(pg.first.동물);
    const info = mk("dl", "page-info");
    if (pg.who) info.append(mk("dt", "", "이름"), mk("dd", "", pg.who));          // 같은 동물이라도 이름으로 구분된다
    table.columns.filter((c) => c !== spec.main && !spec.rest.includes(c)).forEach((c) => {
      const v = pg.first[c];
      info.append(mk("dt", "", c), mk("dd", isNull(v) ? "na" : "", fmt(v)));
    });
    head.append(photo, info);
    const board = mk("div", "postits");
    pg.rows.forEach((r) => {
      const n = postitEl(table, r);
      if (taken && !taken.has(r.id)) n.classList.add("dim");
      board.appendChild(n);
    });
    page.append(head, board, mk("span", "page-no", `- ${no} -`));
    return page;
  }

  const PI_ICON = { 위치: "📍", 빛감지: "💡", 소리: "🔊" };
  // 기록 한 줄 = 포스트잇 한 장 (책 페이지 · 코르크 보드 공용)
  function postitEl(table, r) {
    const spec = POSTIT[table.key];
    const note = mk("div", "postit");
    note.appendChild(mk("b", "pi-main" + (isNull(r[spec.main]) ? " na" : ""), fmt(r[spec.main])));
    spec.rest.forEach((c) => {
      const v = r[c];
      const line = mk("p", "pi-line");
      line.append(mk("span", "pi-k", (PI_ICON[c] ? PI_ICON[c] + " " : "") + c), mk("span", "pi-v" + (isNull(v) ? " na" : c === "빛감지" && v === "On" ? " on" : ""), fmt(v)));
      note.appendChild(line);
    });
    return note;
  }

  // after: 창을 닫은 뒤 부를 함수 (사건 처리 창에서 열었으면 그 창으로 돌아간다)
  function openBook(tableKey, after) {
    const table = TABLES.find((t) => t.key === tableKey);
    const types = LENS_TYPES;
    const L = drafts[tableKey] || (drafts[tableKey] = {
      type: "cmp", conds: [{ col: null, op: "eq", val: null }], join: "and", col: null, mode: "null", vals: [null, null, null], fn: "max", where: { col: null, val: null },
    });
    const logNow = () => { const r = runLens(table, L); if (!r.idle && r.kind !== "msg") logLens(table, L, r); };
    const m = openModal({ title: `${table.title} (${table.rows.length}행)`, cls: `book-window book-${tableKey}-win`, clock: true, onClose: () => { logNow(); if (after) setTimeout(after, 0); } });
    Sfx.open();

    const wrap = mk("div", "book-wrap");
    const tabs = mk("div", "lens-tabs");
    const line = mk("div", "lens-line");
    const lensBox = mk("div", "lens-box");
    lensBox.append(tabs, line);
    const bar = mk("div", "book-bar");
    const count = mk("span", "count-chip");
    const clear = mk("button", "", "필터링 지우기"); clear.type = "button";
    const pager = mk("div", "pager");
    const prev = mk("button", "pg-btn", "◀"); prev.type = "button"; prev.setAttribute("aria-label", "앞 페이지");
    const pageNo = mk("span", "pg-no");
    const next = mk("button", "pg-btn", "▶"); next.type = "button"; next.setAttribute("aria-label", "다음 페이지");
    pager.append(prev, pageNo, next);
    bar.append(count, pager, clear);
    const box = mk("div", "book-spread");
    const main = mk("div", "book-main");
    main.append(box);
    const pages = pagesOf(table.rows);          // 책은 늘 전체 기록. 필터에 맞는 포스트잇만 보드로 떼어 간다
    let spread = 0, taken = null;
    wrap.append(lensBox, bar, main, advancedPanel(table, () => lensCode(table, L)));
    m.body.appendChild(wrap);

    const txt = (t) => mk("span", "lfix", t);
    const colItems = asItems(table.columns.filter((c) => c !== "출입시간"));       // 출입시간은 필터링 열에서 뺐다 (포스트잇에는 그대로 보인다)
    const pickCol = (current, onPick) => dropdown(colItems, current, "열 고르기", onPick, "col");

    const ordered = (col) => !!col && (isNum(col) || ORDERED.includes(col));
    const TAIL = { eq: "와(과) 같은 내용만 보기", ne: "와(과) 다른 내용만 보기", gt: "보다 큰 내용만 보기", lt: "보다 작은 내용만 보기" };
    const condUI = (c) => {
      const cmpOnly = c.op === "gt" || c.op === "lt";
      const cols = cmpOnly ? colItems.filter((it) => ordered(it.value)) : colItems;
      const vals = c.col ? columnValues(table, c.col).filter((it) => !(cmpOnly && it.value === NULL)) : [];
      const out = [dropdown(cols, c.col, "열 고르기", (v) => { c.col = v; c.val = null; render(true); }, "col"), txt(c.col ? josa(c.col, "(이)가") : "이(가)"),
        dropdown(vals, c.val, !c.col ? "먼저 열을 골라요" : c.col === "출입시간" ? "시간 고르기" : "값 고르기", (v) => { c.val = v; render(true); }, "val")];
      let tail = TAIL[c.op];
      if (c.val === NULL) tail = c.op === "eq" ? "비어 있는 내용만 보기" : "채워진 내용만 보기";
      else if (!cmpOnly) tail = (condReady(c) ? josa(String(c.val), "(과)와") : "와(과)") + tail.slice(tail.indexOf(" "));
      out.push(txt(tail));
      return out;
    };

    const render = (flash) => {
      tabs.innerHTML = "";
      types.forEach((t) => {
        const b = mk("button", "lens-tab" + (L.type === "cmp" && L.conds[0].op === t.id ? " on" : ""), t.tab); b.type = "button";
        b.addEventListener("click", () => {
          const c = L.conds[0];
          if (c.op !== t.id || L.type !== "cmp") {
            logNow(); L.type = "cmp"; c.op = t.id;
            if ((t.id === "gt" || t.id === "lt") && (!ordered(c.col) || c.val === NULL)) { c.col = ordered(c.col) ? c.col : null; c.val = null; }   // 크기 비교는 순서 있는 열 · 채워진 값만
          }
          render(true);
        });
        tabs.appendChild(b);
      });
      const gb = mk("button", "lens-tab" + (L.type === "group" ? " on" : ""), "묶어서 세기"); gb.type = "button";
      gb.addEventListener("click", () => { if (L.type !== "group") { logNow(); L.type = "group"; } render(true); });
      tabs.appendChild(gb);
      line.innerHTML = "";
      const T = table.title;
      if (L.type === "cmp") {
        line.append(txt(`${T}에서`), ...condUI(L.conds[0]));
      } else if (L.type === "unique") {
        line.append(txt(`${T}의`), pickCol(L.col, (v) => { L.col = v; render(true); }), txt("에 어떤 값들이 있는지 모아 보기"));
      } else if (L.type === "null") {
        line.append(txt(`${T}에서`), pickCol(L.col, (v) => { L.col = v; render(true); }), txt(L.col ? josa(L.col, "(이)가") : "이(가)"),
          dropdown([{ value: "null", label: "비어 있는" }, { value: "notnull", label: "채워진" }], L.mode, "", (v) => { L.mode = v || "null"; render(true); }, "op"),
          txt("내용만 보기"));
      } else if (L.type === "isin") {
        line.append(txt(`${T}에서`), pickCol(L.col, (v) => { L.col = v; L.vals = [null, null, null]; render(true); }), txt(L.col ? josa(L.col, "(이)가") : "이(가)"));
        const items = L.col ? columnValues(table, L.col).filter((it) => it.value !== NULL) : [];
        L.vals.forEach((v, i) => {
          if (i > 0) line.append(txt(","));
          line.append(dropdown(items, v, i === 0 ? "값 고르기" : "(더 고르기)", (nv) => { L.vals[i] = nv; render(true); }, "val"));
        });
        line.append(txt("중 하나인 내용만 보기"));
      } else if (L.type === "group") {
        line.append(txt(`${T}에서 동물이`), dropdown([{ value: ALL, label: ALL }, ...columnValues(table, "동물").filter((it) => it.value !== NULL)], L.animal, "동물 고르기", (v) => { L.animal = v; render(true); }, "val"), txt("인 내용을"),
          dropdown(asItems(GROUP_COLS), L.col, "열 고르기", (v) => { L.col = v; render(true); }, "col"), txt("별로 묶어서 세기"));
      } else if (L.type === "stat") {
        const w = L.where || (L.where = { col: null, val: null });
        line.append(txt(`${T}에서`),
          dropdown(colItems, w.col, "(조건 없이 전체)", (v) => { w.col = v; w.val = null; render(true); }, "col"),
          txt(w.col ? josa(w.col, "(이)가") : "이(가)"),
          w.col ? dropdown(columnValues(table, w.col).filter((it) => it.value !== NULL), w.val, "값 고르기", (v) => { w.val = v; render(true); }, "val")
                : dropdown([], null, "값", () => {}, "val"),
          txt("인 내용의"), pickCol(L.col, (v) => { L.col = v; render(true); }), txt("에서"),
          dropdown(["max", "min", "mean", "sum"].map((f) => ({ value: f, label: FN_WORD[f] })), L.fn, "", (v) => { L.fn = v || "max"; render(true); }, "op"),
          txt("값 찾기"));
      }
      const res = runLens(table, L);
      drawResult(res);
      clear.disabled = res.idle && !L.col && !L.animal && !L.conds.some((c) => c.col) && !L.vals.some((v) => v !== null);
      if (flash) { box.classList.remove("flash"); void box.offsetWidth; box.classList.add("flash"); }
    };

    // 왼쪽 책: 전체 기록을 펼친 책 2쪽씩 (떼어 간 포스트잇 자리는 점선)
    const showSpread = () => {
      box.innerHTML = ""; box.classList.remove("series-view");
      const last = Math.max(0, Math.ceil(pages.length / 2) - 1);
      spread = Math.min(spread, last);
      pages.slice(spread * 2, spread * 2 + 2).forEach((pg, i) => box.appendChild(pageEl(table, pg, spread * 2 + i + 1, taken)));
      pageNo.textContent = `${spread * 2 + 1}–${Math.min(pages.length, spread * 2 + 2)} / ${pages.length}쪽`;
      prev.disabled = spread === 0;
      next.disabled = spread >= last;
      box.scrollTop = 0;
    };
    prev.addEventListener("click", () => { spread -= 1; Sfx.click(); showSpread(); });
    next.addEventListener("click", () => { spread += 1; Sfx.click(); showSpread(); });

    // 필터에 맞는 포스트잇만 밝게, 나머지는 흐리게
    // 묶어서 세기: 책 자리에 결과표 (pandas Series 처럼). 버튼으로 막대그래프로 바꿔 본다
    let chartOn = false;
    const showSeries = (res) => {
      box.innerHTML = ""; box.classList.add("series-view");
      const page = mk("article", "book-page series-page");
      const head = mk("div", "series-head");
      head.appendChild(mk("p", "series-title", `${L.animal === ALL ? "전체 동물" : L.animal} · ${L.col}별 줄 수 · ${res.items.length}묶음`));
      const tog = mk("button", "primary", chartOn ? "표로 보기" : "그래프로 시각화하기"); tog.type = "button";
      tog.addEventListener("click", () => { chartOn = !chartOn; Sfx.click(); showSeries(res); });
      head.appendChild(tog);
      page.appendChild(head);
      if (chartOn) page.appendChild(chartOf(res.items, L.col, "줄 수", true));
      else { const sc = mk("div", "table-scroll"); sc.appendChild(inkTable([L.col, "줄 수"], res.items)); page.appendChild(sc); }
      page.appendChild(mk("p", "series-code", chartOn ? `${lensCode(table, L)}.plot.bar()` : lensCode(table, L)));
      box.appendChild(page);
      pageNo.textContent = "묶어서 세기 결과"; prev.disabled = true; next.disabled = true;
    };
    const drawResult = (res) => {
      taken = null;
      if (res.kind === "series") {
        count.textContent = `${table.rows.length}줄 → ${res.items.length}묶음`;
        showSeries(res);
        return;
      }
      if (res.idle) {
        count.textContent = `전체 ${res.rows.length}줄 · ${pages.length}쪽`;
      } else {
        taken = new Set(res.rows.map((r) => r.id));
        count.textContent = `${table.rows.length}줄 → ${res.rows.length}줄`;
        const at = pages.findIndex((pg) => pg.rows.some((r) => taken.has(r.id)));
        if (at >= 0) spread = Math.floor(at / 2);           // 책은 첫 번째로 맞는 페이지로 넘어간다
      }
      showSpread();
    };

    clear.addEventListener("click", () => {
      logNow(); chartOn = false;
      Object.assign(L, { animal: null, conds: [{ col: null, op: "eq", val: null }], join: "and", col: null, mode: "null", vals: [null, null, null], fn: "max", where: { col: null, val: null } });
      render(true);
    });
    render();
  }

  // 고급 모드: 실제 pandas 코드를 써서 실행한다 (advanced.js 의 PyLite). 책 창 맨 아래.
  function advancedPanel(table, currentCode) {
    const d = mk("details", "adv");
    d.appendChild(mk("summary", "", "고급 모드 · 코드로 직접 써 보기"));
    const area = mk("textarea", "cmd");
    area.spellcheck = false;
    area.rows = 3;
    area.placeholder = `예) ${table.varName}[ ${table.varName}['${table.columns[0]}'] == '...' ]`;
    const btns = mk("div", "cmd-buttons");
    const run = mk("button", "primary", "실행 (Ctrl+Enter)"); run.type = "button";
    const fill = mk("button", "", "필터링을 코드로"); fill.type = "button";
    btns.append(run, fill);
    const out = mk("div", "adv-out");
    d.append(mk("p", "hint", "쓸 수 있는 표: df_entry (출입표). 여러 줄도 되고, a = ... 처럼 이름을 붙일 수도 있어요."), area, btns, out);
    const exec = () => {
      out.innerHTML = "";
      const r = PyLite.run(area.value, { df_entry: TABLES[0] });
      r.printed.forEach((v) => out.appendChild(renderPy(v)));
      if (r.error) out.appendChild(mk("pre", "error", r.error));
      else if (r.value !== undefined) out.appendChild(renderPy(r.value));
      if (!out.childNodes.length) out.appendChild(mk("p", "hint", "실행했어요. (보여 줄 결과가 없어요)"));
    };
    run.addEventListener("click", exec);
    fill.addEventListener("click", () => { area.value = currentCode(); area.focus(); });
    area.addEventListener("keydown", (e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); exec(); } });
    d.addEventListener("toggle", () => { if (d.open && !area.value) area.value = currentCode(); });
    return d;
  }

  // PyLite 결과 → 화면
  function renderPy(v) {
    const kind = PyLite.kindOf(v);
    const wrap = mk("div", "py-result");
    if (kind === "df") {
      wrap.appendChild(mk("p", "py-cap", `표 · ${v.rows.length}행 × ${v.cols.length}열` + (v.rows.length > 200 ? " (앞 200행만 보여요)" : "")));
      const sc = mk("div", "table-scroll"); sc.appendChild(rowsTable(v.cols, v.rows.slice(0, 200), true)); wrap.appendChild(sc);
    } else if (kind === "series") {
      wrap.appendChild(mk("p", "py-cap", `열(Series) · ${v.name || ""} · 길이 ${v.vals.length}` + (v.vals.length > 200 ? " (앞 200개만 보여요)" : "")));
      const sc = mk("div", "table-scroll");
      if (Array.isArray(v.indexName)) sc.appendChild(inkTable([...v.indexName, v.name || "값"], v.vals.slice(0, 200).map((x, i) => [...v.idx[i].items, isNull(x) ? "NaN" : x])));
      else sc.appendChild(pairTable([v.indexName || "", v.name || "값"], v.vals.slice(0, 200).map((x, i) => [v.idx[i], isNull(x) ? "NaN" : x])));
      wrap.appendChild(sc);
    } else if (kind === "chart") {
      const multi = Array.isArray(v.s.indexName);
      wrap.appendChild(mk("p", "py-cap", `막대그래프 · ${multi ? v.s.indexName.join(", ") : v.s.indexName || v.s.name || ""}`));
      wrap.appendChild(chartOf(v.s.idx.map((k, i) => [k, v.s.vals[i]]), multi ? v.s.indexName[1] : v.s.indexName || "", v.s.name || "값"));
    } else if (kind === "list") {
      wrap.appendChild(mk("p", "py-cap", `목록 · ${v.length}개`));
      wrap.appendChild(chips(v));
    } else {
      wrap.appendChild(mk("pre", "out", PyLite.repr(v)));
    }
    return wrap;
  }

  // 쓴 필터링 하나를 game.js 로 넘긴다: { table, code, sentence, result }
  function logLens(table, L, res) {
    const snap = JSON.parse(JSON.stringify({ type: L.type, animal: L.animal, conds: L.conds.filter(condReady), join: L.join, col: L.col, mode: L.mode, vals: L.vals.filter((v) => v !== null), fn: L.fn, where: L.where }));
    const result = res.kind === "rows" ? `${res.rows.length}줄` : res.kind === "values" ? `${res.values.length}가지` : res.kind === "series" ? `${res.items.length}묶음` : res.kind === "stat" ? String(res.value) : "";
    if (onLens) onLens({ table: table.key, code: lensCode(table, snap), sentence: lensSentence(table, snap), result });
  }

  function reset() { drafts = {}; }

  return { openBook, reset, set onLens(fn) { onLens = fn; } };
})();
