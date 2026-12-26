// ============================================================
// investigate.js — 장부 조사 (출입표 · 택배장부)
//   책을 열고, 드롭다운으로 필터링 문장을 골라 기록을 걸러 본다.
//   왼쪽은 책(동물 증명사진 + 포스트잇), 오른쪽은 필터에 맞는 포스트잇만 떼어 붙인 코르크 보드.
//   맨 아래 고급 모드에서는 pandas 코드를 직접 써서 실행할 수 있다 (advanced.js).
//   필터링을 하나 쓸 때마다 Inv.onLens 로 game.js 에 알린다 (사건 판단 조건 · 정산서 코드 모음).
// game.js 의 mk / $ / openModal 을 쓴다.
// ============================================================

const Inv = (() => {
  const NUMERIC = ["소리"];                       // 숫자 열
  const ORDERED = ["출입시간", "배달도착날짜", "배달주문날짜"];   // 순서가 있는 글자 열 (크기 비교 가능)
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

  // ---------- 드롭다운 ----------
  // items: [{ value, label }] (value 는 아무 값이나), current: 지금 고른 value
  function dropdown(items, current, placeholder, onPick, cls) {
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
    return { eq: x === y, ne: x !== y, ge: x >= y, le: x <= y }[c.op];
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
      case "group": {
        if (!L.col) return { kind: "rows", rows, idle: true };
        const m = new Map();
        rows.forEach((r) => { const k = isNull(r[L.col]) ? "NaN" : r[L.col]; m.set(k, (m.get(k) || 0) + 1); });
        return { kind: "series", col: L.col, items: [...m.entries()].sort((x, y) => String(x[0]).localeCompare(String(y[0]), "ko", { numeric: true })) };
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
  const OP_WORD = { eq: "같은", ne: "다른", ge: "보다 크거나 같은", le: "보다 작거나 같은" };
  const OP_CODE = { eq: "==", ne: "!=", ge: ">=", le: "<=" };
  const FN_WORD = { max: "가장 큰", min: "가장 작은", mean: "평균", sum: "합" };

  function condText(c) {
    const col = c.col || "[열]", val = c.val === null || c.val === undefined ? "[값]" : String(c.val);
    const cj = c.col ? josa(col, "(이)가") : "이(가)";
    if (c.val === NULL) return `${col}${cj} ${c.op === "eq" ? "비어 있는" : "채워진"}`;
    if (c.op === "ge" || c.op === "le") return `${col}${cj} ${val} ${OP_WORD[c.op]}`;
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
      case "group": return `${T}${josa(T, "(을)를")} ${L.col}별로 묶어서 세기`;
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
      case "group": return L.col ? `${df}.groupby('${L.col}').size()` : df;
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
  function chips(values) {
    const list = mk("div", "value-list big");
    values.forEach((v) => list.appendChild(mk("span", "chip" + (isNull(v) ? " na" : ""), fmt(v))));
    return list;
  }

  // ---------- 책 창: 렌즈 문장(드롭다운) + 표 + 고급 모드 ----------
  function columnValues(table, col) {
    const vals = [...new Set(table.rows.map((r) => r[col]).filter((v) => !isNull(v)))];
    vals.sort(isNum(col) ? (a, b) => a - b : (a, b) => String(a).localeCompare(String(b), "ko", { numeric: true }));
    const items = asItems(vals);
    if (table.rows.some((r) => isNull(r[col]))) items.push({ value: NULL, label: "비어 있음 (NaN)" });
    return items;
  }

  // ---------- 책 페이지: 동물 증명사진 1장 + 기록 한 줄 = 포스트잇 한 장 ----------
  const POSTIT = {
    entry: { main: "출입시간", rest: ["위치", "빛감지", "소리"] },
    delivery: { main: "제품", rest: ["배달도착날짜", "배달주문날짜"] },
  };
  // 눌러서 필터링하는 요소 (마우스 · 키보드 모두)
  function clickable(node, title, fn) {
    node.classList.add("pick");
    node.title = title;
    node.tabIndex = 0;
    node.setAttribute("role", "button");
    node.addEventListener("click", fn);
    node.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); fn(); } });
  }
  // 같은 주민(who)의 줄끼리 한 페이지로. 미등록은 호수별로 한 페이지. 순서는 주민 명부 순, 미등록은 맨 뒤
  function pagesOf(rows) {
    const map = new Map();
    rows.forEach((r) => {
      const key = r.who || "?" + (r.호수 ?? "") + (r.동물 ?? "");
      if (!map.has(key)) map.set(key, { who: r.who, first: r, rows: [] });
      map.get(key).rows.push(r);
    });
    const order = (p) => (p.who ? RESIDENTS.findIndex((x) => x.key === p.who) : 999);
    return [...map.values()].sort((a, b) => order(a) - order(b));
  }

  // taken: 코르크 보드로 떼어 간 줄(id). 그 자리에는 점선 자국만 남는다
  function pageEl(table, pg, no, taken, pick) {
    const spec = POSTIT[table.key];
    const dim = taken && taken.size && !pg.rows.some((r) => taken.has(r.id));      // 필터에 맞는 줄이 없는 페이지는 흐리게
    const page = mk("article", "book-page" + (pg.who ? "" : " unknown") + (dim ? " dim" : ""));
    const head = mk("div", "page-head");
    const photo = mk("div", "id-photo");
    photo.innerHTML = portraitPx(pg.first.동물);
    const byCol = !isNull(pg.first.동물) || isNull(pg.first.호수) ? "동물" : "호수";       // 사진을 누르면: 동물 (동물 정보가 없으면 호수) 로 거르기
    clickable(photo, `눌러서 ${byCol}이(가) ${isNull(pg.first[byCol]) ? "비어 있는" : pg.first[byCol] + "인"} 기록만 보기`, () => pick(byCol, pg.first[byCol]));
    const info = mk("dl", "page-info");
    table.columns.filter((c) => c !== spec.main && !spec.rest.includes(c)).forEach((c) => {
      const v = pg.first[c];
      const dd = mk("dd", isNull(v) ? "na" : "", fmt(v));
      if (c === "호수" || c === "동물") clickable(dd, `눌러서 ${c}이(가) ${isNull(v) ? "비어 있는" : v + "인"} 기록만 보기`, () => pick(c, v));
      info.append(mk("dt", "", c), dd);
    });
    head.append(photo, info);
    const board = mk("div", "postits");
    pg.rows.forEach((r) => {
      if (taken && taken.has(r.id)) { board.appendChild(mk("div", "postit taken", "보드로 떼어 감 →")); return; }
      board.appendChild(postitEl(table, r));
    });
    page.append(head, board, mk("span", "page-no", `- ${no} -`));
    return page;
  }

  // 기록 한 줄 = 포스트잇 한 장 (책 페이지 · 코르크 보드 공용)
  function postitEl(table, r) {
    const spec = POSTIT[table.key];
    const note = mk("div", "postit");
    note.appendChild(mk("b", "pi-main" + (isNull(r[spec.main]) ? " na" : ""), fmt(r[spec.main])));
    spec.rest.forEach((c) => {
      const v = r[c];
      const line = mk("p", "pi-line");
      line.append(mk("span", "pi-k", c), mk("span", "pi-v" + (isNull(v) ? " na" : c === "빛감지" && v === "On" ? " on" : ""), fmt(v)));
      note.appendChild(line);
    });
    return note;
  }

  // 코르크 보드에 붙는 포스트잇: 압정 + 누구 기록인지 작은 증명사진 스티커
  function corkNote(table, r, i) {
    const note = postitEl(table, r);
    note.classList.add("cork-note");
    note.style.setProperty("--d", `${Math.min(i, 12) * 0.05}s`);
    const who = mk("div", "cn-who");
    const sticker = mk("span", "cn-photo");
    sticker.innerHTML = portraitPx(r.동물);
    who.append(sticker, mk("span", "cn-name" + (isNull(r.동물) ? " na" : ""), `${isNull(r.동물) ? "미등록" : r.동물} · ${isNull(r.호수) ? "호수 없음" : r.호수 + "호"}`));
    note.prepend(mk("span", "pin"), who);
    return note;
  }

  // 코르크 보드에 붙는 결과 메모 (값 모아 보기 · 묶어서 세기 · 가장 큰/작은 값)
  function corkMemo(title, content) {
    const memo = mk("div", "postit cork-note memo");
    memo.append(mk("span", "pin"), mk("b", "pi-main", title), content);
    return memo;
  }

  // after: 창을 닫은 뒤 부를 함수 (사건 처리 창에서 열었으면 그 창으로 돌아간다)
  function openBook(tableKey, after) {
    const table = TABLES.find((t) => t.key === tableKey);
    const types = LENS_TYPES;
    const L = drafts[tableKey] || (drafts[tableKey] = {
      type: "cmp", conds: [{ col: null, op: "eq", val: null }], join: "and", col: null, mode: "null", vals: [null, null, null], fn: "max", where: { col: null, val: null },
    });
    const logNow = () => { const r = runLens(table, L); if (!r.idle && r.kind !== "msg") logLens(table, L, r); };
    const m = openModal({ title: `${table.title} (${table.rows.length}행)`, cls: `book-window book-${tableKey}-win`, onClose: () => { logNow(); if (after) setTimeout(after, 0); } });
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
    const cork = mk("aside", "cork");
    const corkHead = mk("p", "cork-title", "떼어 붙인 포스트잇");
    const corkList = mk("div", "cork-list");
    cork.append(corkHead, corkList);
    const main = mk("div", "book-main");
    main.append(box, cork);
    const pages = pagesOf(table.rows);          // 책은 늘 전체 기록. 필터에 맞는 포스트잇만 보드로 떼어 간다
    let spread = 0, taken = new Set();
    wrap.append(lensBox, bar, main, advancedPanel(table, () => lensCode(table, L)));
    m.body.appendChild(wrap);

    // 책의 사진 · 호수 · 동물을 누르면 그 값으로 '같은 내용만 보기'를 바로 건다
    const pick = (col, val) => {
      logNow();
      if (L.type !== "cmp") { L.type = "cmp"; L.col = null; L.vals = [null, null, null]; }
      L.conds = [{ col, op: "eq", val: isNull(val) ? NULL : val }];
      L.join = "and";
      Sfx.click();
      render(true);
    };

    const txt = (t) => mk("span", "lfix", t);
    const colItems = asItems(table.columns);
    const pickCol = (current, onPick) => dropdown(colItems, current, "열 고르기", onPick, "col");

    const condUI = (c) => {
      const out = [pickCol(c.col, (v) => { c.col = v; c.val = null; c.op = "eq"; render(true); })];
      out.push(txt(c.col ? josa(c.col, "(이)가") : "이(가)"));
      out.push(c.col ? dropdown(columnValues(table, c.col), c.val, "값 고르기", (v) => { c.val = v; render(true); }, "val")
                     : dropdown([], null, "값 고르기", () => {}, "val"));
      if (!(c.col && isNum(c.col)) && c.val !== NULL) out.push(txt(condReady(c) ? josa(String(c.val), "(과)와") : "와(과)"));
      const ops = c.col && (isNum(c.col) || ORDERED.includes(c.col)) ? ["eq", "ne", "ge", "le"] : ["eq", "ne"];
      if (!ops.includes(c.op)) c.op = "eq";
      if (c.val === NULL) out.push(dropdown([{ value: "eq", label: "비어 있는" }, { value: "ne", label: "채워진" }], c.op, "", (v) => { c.op = v || "eq"; render(true); }, "op"));
      else out.push(dropdown(ops.map((o) => ({ value: o, label: OP_WORD[o] })), c.op, "", (v) => { c.op = v || "eq"; render(true); }, "op"));
      return out;
    };

    const render = (flash) => {
      tabs.innerHTML = "";
      types.forEach((t) => {
        const b = mk("button", "lens-tab" + (L.type === t.id ? " on" : ""), t.tab); b.type = "button";
        b.addEventListener("click", () => { if (L.type !== t.id) { logNow(); L.type = t.id; L.col = null; L.vals = [null, null, null]; } render(true); });
        tabs.appendChild(b);
      });
      line.innerHTML = "";
      const T = table.title;
      if (L.type === "cmp") {
        line.append(txt(`${T}에서`), ...condUI(L.conds[0]));
        if (L.conds[1]) {
          const joins = ["and", "or"];
          line.append(dropdown(joins.map((j) => ({ value: j, label: j === "or" ? "이거나" : "이고" })), L.join, "", (v) => { L.join = v || "and"; render(true); }, "op join"));
          line.append(...condUI(L.conds[1]));
        }
        line.append(txt("내용만 보기"));
        const add = mk("button", "lens-add", L.conds[1] ? "✕ 조건 빼기" : "+ 조건 잇기 (이고/이거나)"); add.type = "button";
        add.addEventListener("click", () => { if (L.conds[1]) L.conds.pop(); else L.conds.push({ col: null, op: "eq", val: null }); render(true); });
        line.appendChild(add);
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
        line.append(txt(`${T}${josa(T, "(을)를")}`), pickCol(L.col, (v) => { L.col = v; render(true); }), txt("별로 묶어서 세기"));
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
      clear.disabled = res.idle && !L.col && !L.conds.some((c) => c.col) && !L.vals.some((v) => v !== null);
      if (flash) { cork.classList.remove("flash"); void cork.offsetWidth; cork.classList.add("flash"); }
    };

    // 왼쪽 책: 전체 기록을 펼친 책 2쪽씩 (떼어 간 포스트잇 자리는 점선)
    const showSpread = () => {
      box.innerHTML = "";
      const last = Math.max(0, Math.ceil(pages.length / 2) - 1);
      spread = Math.min(spread, last);
      pages.slice(spread * 2, spread * 2 + 2).forEach((pg, i) => box.appendChild(pageEl(table, pg, spread * 2 + i + 1, taken, pick)));
      pageNo.textContent = `${spread * 2 + 1}–${Math.min(pages.length, spread * 2 + 2)} / ${pages.length}쪽`;
      prev.disabled = spread === 0;
      next.disabled = spread >= last;
      box.scrollTop = 0;
    };
    prev.addEventListener("click", () => { spread -= 1; Sfx.click(); showSpread(); });
    next.addEventListener("click", () => { spread += 1; Sfx.click(); showSpread(); });

    // 오른쪽 코르크 보드: 필터에 맞는 포스트잇(또는 결과 메모)만 한눈에
    const drawResult = (res) => {
      corkList.innerHTML = "";
      taken = new Set();
      if (res.kind === "rows" && res.idle) {
        count.textContent = `전체 ${res.rows.length}줄 · ${pages.length}쪽`;
        corkHead.textContent = "떼어 붙인 포스트잇";
        corkList.appendChild(mk("p", "cork-empty", "위 문장의 빈칸을 채우거나, 책의 동물 사진 · 호수를 눌러 보세요.\n조건에 맞는 포스트잇만 책에서 떼어 여기에 붙어요."));
      } else if (res.kind === "rows") {
        res.rows.forEach((r) => taken.add(r.id));
        count.textContent = `${table.rows.length}줄 → ${res.rows.length}줄`;
        corkHead.textContent = `떼어 붙인 포스트잇 · ${res.rows.length}장`;
        if (!res.rows.length) corkList.appendChild(mk("p", "cork-empty zero", "붙일 포스트잇이 없어요 (0줄).\n없다는 것도 단서예요."));
        res.rows.forEach((r, i) => corkList.appendChild(corkNote(table, r, i)));
        const at = pages.findIndex((pg) => pg.rows.some((r) => taken.has(r.id)));
        if (at >= 0) spread = Math.floor(at / 2);           // 책은 첫 포스트잇을 떼어 낸 페이지로 넘어간다
      } else if (res.kind === "values") {
        count.textContent = `${res.col}: ${res.values.length}가지`;
        corkHead.textContent = "결과 메모";
        corkList.appendChild(corkMemo(`${res.col}에 들어 있는 값 · ${res.values.length}가지`, chips(res.values)));
      } else if (res.kind === "series") {
        count.textContent = `${res.items.length}묶음`;
        corkHead.textContent = "결과 메모";
        corkList.appendChild(corkMemo(`${res.col}별 줄 수`, pairTable([res.col, "줄 수"], res.items.map(([k, n]) => [k, `${n}건`]))));
      } else if (res.kind === "stat") {
        count.textContent = `${res.col}의 ${FN_WORD[res.fn]} 값`;
        corkHead.textContent = "결과 메모";
        const list = mk("div", "value-list big"); list.appendChild(mk("span", "chip stat", String(res.value)));
        corkList.appendChild(corkMemo(lensSentence(table, L), list));
      } else {
        count.textContent = "결과 없음";
        corkHead.textContent = "결과 메모";
        corkList.appendChild(corkMemo("결과 없음", mk("p", "memo-text", res.text)));
      }
      corkList.scrollTop = 0;
      showSpread();
    };

    clear.addEventListener("click", () => {
      logNow();
      Object.assign(L, { conds: [{ col: null, op: "eq", val: null }], join: "and", col: null, mode: "null", vals: [null, null, null], fn: "max", where: { col: null, val: null } });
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
    d.append(mk("p", "hint", "쓸 수 있는 표: df_entry (출입표), df_delivery (택배장부). 여러 줄도 되고, a = ... 처럼 이름을 붙일 수도 있어요."), area, btns, out);
    const exec = () => {
      out.innerHTML = "";
      const r = PyLite.run(area.value, { df_entry: TABLES[0], df_delivery: TABLES[1] });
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
      const sc = mk("div", "table-scroll"); sc.appendChild(pairTable([v.indexName || "", v.name || "값"], v.vals.slice(0, 200).map((x, i) => [v.idx[i], isNull(x) ? "NaN" : x]))); wrap.appendChild(sc);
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
    const snap = JSON.parse(JSON.stringify({ type: L.type, conds: L.conds.filter(condReady), join: L.join, col: L.col, mode: L.mode, vals: L.vals.filter((v) => v !== null), fn: L.fn, where: L.where }));
    const result = res.kind === "rows" ? `${res.rows.length}줄` : res.kind === "values" ? `${res.values.length}가지` : res.kind === "series" ? `${res.items.length}묶음` : res.kind === "stat" ? String(res.value) : "";
    if (onLens) onLens({ table: table.key, code: lensCode(table, snap), sentence: lensSentence(table, snap), result });
  }

  function reset() { drafts = {}; }

  return { openBook, reset, set onLens(fn) { onLens = fn; } };
})();
