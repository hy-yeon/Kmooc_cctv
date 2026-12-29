// ============================================================
// portraits.js — 책(출입표 · 택배장부) 페이지에 붙는 동물 증명사진 (SVG)
// portraitSvg("햄스터") → <svg> 글자. 모르는 동물이나 빈 값(미등록)은 물음표 실루엣.
// 새 동물을 넣으려면 FACES 에 하나 더 그리면 된다 (viewBox 0 0 100 120, 얼굴은 대략 x 20~80, y 20~90).
// ============================================================

const portraitSvg = (() => {
  const INK = "#2a241a";
  const eye = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r || 3}" fill="${INK}"/><circle cx="${x + 1}" cy="${y - 1}" r="1" fill="#fff"/>`;
  const smile = (y) => `<path d="M44 ${y} Q50 ${y + 5} 56 ${y}" fill="none" stroke="${INK}" stroke-width="2" stroke-linecap="round"/>`;

  // 동물마다: shirt(옷 색), face(얼굴 SVG)
  const FACES = {
    햄스터: { shirt: "#b5523b", face: `
      <circle cx="30" cy="36" r="9" fill="#d9a066" stroke="${INK}" stroke-width="2"/><circle cx="30" cy="36" r="4.5" fill="#e8a0a0"/>
      <circle cx="70" cy="36" r="9" fill="#d9a066" stroke="${INK}" stroke-width="2"/><circle cx="70" cy="36" r="4.5" fill="#e8a0a0"/>
      <ellipse cx="50" cy="60" rx="31" ry="28" fill="#d9a066" stroke="${INK}" stroke-width="2.5"/>
      <ellipse cx="34" cy="70" rx="11" ry="9" fill="#f3e3c3"/><ellipse cx="66" cy="70" rx="11" ry="9" fill="#f3e3c3"/>
      ${eye(40, 56)}${eye(60, 56)}<ellipse cx="50" cy="66" rx="3" ry="2.2" fill="#e8a0a0"/>${smile(70)}` },
    토끼: { shirt: "#3a6f8f", face: `
      <ellipse cx="38" cy="24" rx="8" ry="24" fill="#f2f0ea" stroke="${INK}" stroke-width="2.5"/><ellipse cx="38" cy="24" rx="3.5" ry="17" fill="#e8a0a0"/>
      <ellipse cx="62" cy="24" rx="8" ry="24" fill="#f2f0ea" stroke="${INK}" stroke-width="2.5"/><ellipse cx="62" cy="24" rx="3.5" ry="17" fill="#e8a0a0"/>
      <ellipse cx="50" cy="64" rx="26" ry="25" fill="#f2f0ea" stroke="${INK}" stroke-width="2.5"/>
      ${eye(41, 60)}${eye(59, 60)}<path d="M47 68 L53 68 L50 72 Z" fill="#e8a0a0"/>${smile(73)}` },
    게코도마뱀: { shirt: "#2d2d2d", face: `
      <ellipse cx="50" cy="64" rx="30" ry="24" fill="#7fb069" stroke="${INK}" stroke-width="2.5"/>
      <circle cx="35" cy="54" r="10" fill="#f2c14e" stroke="${INK}" stroke-width="2"/><rect x="34" y="47" width="2.5" height="14" rx="1" fill="${INK}"/>
      <circle cx="65" cy="54" r="10" fill="#f2c14e" stroke="${INK}" stroke-width="2"/><rect x="64" y="47" width="2.5" height="14" rx="1" fill="${INK}"/>
      <circle cx="44" cy="72" r="1.5" fill="${INK}"/><circle cx="56" cy="72" r="1.5" fill="${INK}"/>
      <path d="M36 78 Q50 86 64 78" fill="none" stroke="${INK}" stroke-width="2" stroke-linecap="round"/>
      <circle cx="30" cy="74" r="2" fill="#5f9150"/><circle cx="70" cy="74" r="2" fill="#5f9150"/>` },
    고양이: { shirt: "#5b6b3a", face: `
      <path d="M24 50 L28 22 L46 40 Z" fill="#e08a3c" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round"/>
      <path d="M76 50 L72 22 L54 40 Z" fill="#e08a3c" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round"/>
      <ellipse cx="50" cy="62" rx="29" ry="26" fill="#e08a3c" stroke="${INK}" stroke-width="2.5"/>
      <path d="M50 37 V46 M42 39 L44 47 M58 39 L56 47" stroke="#b9652a" stroke-width="3" stroke-linecap="round"/>
      <ellipse cx="50" cy="72" rx="12" ry="9" fill="#f6d7a8"/>
      <ellipse cx="39" cy="58" rx="5" ry="6" fill="#9be564" stroke="${INK}" stroke-width="1.5"/><rect x="38" y="53" width="2" height="10" fill="${INK}"/>
      <ellipse cx="61" cy="58" rx="5" ry="6" fill="#9be564" stroke="${INK}" stroke-width="1.5"/><rect x="60" y="53" width="2" height="10" fill="${INK}"/>
      <path d="M47 68 L53 68 L50 71 Z" fill="#e8a0a0"/>
      <path d="M22 66 H36 M22 72 L36 70 M78 66 H64 M78 72 L64 70" stroke="${INK}" stroke-width="1.2"/>` },
    오소리: { shirt: "#6b4a2a", face: `
      <circle cx="28" cy="42" r="7" fill="#5a5f64" stroke="${INK}" stroke-width="2"/><circle cx="72" cy="42" r="7" fill="#5a5f64" stroke="${INK}" stroke-width="2"/>
      <ellipse cx="50" cy="62" rx="28" ry="27" fill="#8a8f94" stroke="${INK}" stroke-width="2.5"/>
      <path d="M50 35 C44 50 44 70 50 84 C56 70 56 50 50 35 Z" fill="#f2f0ea"/>
      <path d="M30 52 C36 50 42 56 42 64 C36 64 30 60 30 52 Z" fill="#26292c"/><path d="M70 52 C64 50 58 56 58 64 C64 64 70 60 70 52 Z" fill="#26292c"/>
      ${eye(38, 59, 2.5)}${eye(62, 59, 2.5)}<ellipse cx="50" cy="78" rx="4" ry="3" fill="${INK}"/>` },
    사슴: { shirt: "#8a3b2f", face: `
      <path d="M38 34 L30 10 M33 20 L24 16 M62 34 L70 10 M67 20 L76 16" stroke="#d8c9a0" stroke-width="4" stroke-linecap="round"/>
      <ellipse cx="22" cy="48" rx="11" ry="5" transform="rotate(-20 22 48)" fill="#a9713f" stroke="${INK}" stroke-width="2"/>
      <ellipse cx="78" cy="48" rx="11" ry="5" transform="rotate(20 78 48)" fill="#a9713f" stroke="${INK}" stroke-width="2"/>
      <ellipse cx="50" cy="60" rx="22" ry="28" fill="#a9713f" stroke="${INK}" stroke-width="2.5"/>
      <ellipse cx="50" cy="76" rx="13" ry="11" fill="#e9d6b4"/>
      ${eye(41, 54)}${eye(59, 54)}<circle cx="50" cy="72" r="5" fill="#e5484d" stroke="${INK}" stroke-width="1.5"/>${smile(80)}` },
    고슴도치: { shirt: "#3a5f7a", face: `
      <path d="M50 22 L58 30 L68 24 L70 36 L82 36 L78 48 L88 56 L78 62 L82 74 L22 74 L18 62 L12 56 L22 48 L18 36 L30 36 L32 24 L42 30 Z" fill="#39c21f" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>
      <ellipse cx="50" cy="66" rx="22" ry="20" fill="#e9d3a8" stroke="${INK}" stroke-width="2.5"/>
      ${eye(42, 62)}${eye(58, 62)}<circle cx="50" cy="72" r="3.5" fill="${INK}"/>${smile(77)}` },
    펭귄: { shirt: "#3a4f7a", face: `
      <ellipse cx="50" cy="62" rx="28" ry="30" fill="#2b3040" stroke="${INK}" stroke-width="2.5"/>
      <ellipse cx="50" cy="68" rx="19" ry="21" fill="#f4f1ea"/>
      <ellipse cx="40" cy="58" rx="7" ry="8" fill="#f4f1ea"/><ellipse cx="60" cy="58" rx="7" ry="8" fill="#f4f1ea"/>
      ${eye(41, 58)}${eye(59, 58)}<path d="M43 67 L57 67 L50 77 Z" fill="#f2a33a" stroke="${INK}" stroke-width="1.5" stroke-linejoin="round"/>` },
    염소: { shirt: "#4a6b4a", face: `
      <path d="M38 36 C30 30 30 18 40 16" fill="none" stroke="#9a8a6a" stroke-width="5" stroke-linecap="round"/>
      <path d="M62 36 C70 30 70 18 60 16" fill="none" stroke="#9a8a6a" stroke-width="5" stroke-linecap="round"/>
      <ellipse cx="22" cy="48" rx="11" ry="5" transform="rotate(15 22 48)" fill="#e6e2d8" stroke="${INK}" stroke-width="2"/>
      <ellipse cx="78" cy="48" rx="11" ry="5" transform="rotate(-15 78 48)" fill="#e6e2d8" stroke="${INK}" stroke-width="2"/>
      <ellipse cx="50" cy="58" rx="21" ry="27" fill="#e6e2d8" stroke="${INK}" stroke-width="2.5"/>
      <path d="M44 82 L50 98 L56 82 Z" fill="#cfc8b8" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>
      <rect x="37" y="52" width="8" height="3" rx="1.5" fill="${INK}"/><rect x="55" y="52" width="8" height="3" rx="1.5" fill="${INK}"/>
      <ellipse cx="50" cy="72" rx="5" ry="3" fill="#b9a6a0"/>` },
    카피바라: { shirt: "#2f6b5a", face: `
      <circle cx="30" cy="38" r="6" fill="#7a5235" stroke="${INK}" stroke-width="2"/><circle cx="70" cy="38" r="6" fill="#7a5235" stroke="${INK}" stroke-width="2"/>
      <rect x="22" y="36" width="56" height="52" rx="20" fill="#9a6b45" stroke="${INK}" stroke-width="2.5"/>
      <rect x="32" y="62" width="36" height="24" rx="10" fill="#7a5235"/>
      <rect x="35" y="52" width="9" height="3" rx="1.5" fill="${INK}"/><rect x="56" y="52" width="9" height="3" rx="1.5" fill="${INK}"/>
      <ellipse cx="44" cy="70" rx="2.5" ry="2" fill="${INK}"/><ellipse cx="56" cy="70" rx="2.5" ry="2" fill="${INK}"/>
      <path d="M44 79 H56" stroke="${INK}" stroke-width="2" stroke-linecap="round"/>` },
    곰: { shirt: "#4a4f6b", face: `
      <circle cx="28" cy="34" r="10" fill="#6b4226" stroke="${INK}" stroke-width="2.5"/><circle cx="28" cy="34" r="5" fill="#b98b5e"/>
      <circle cx="72" cy="34" r="10" fill="#6b4226" stroke="${INK}" stroke-width="2.5"/><circle cx="72" cy="34" r="5" fill="#b98b5e"/>
      <ellipse cx="50" cy="58" rx="30" ry="29" fill="#6b4226" stroke="${INK}" stroke-width="2.5"/>
      <ellipse cx="50" cy="70" rx="14" ry="11" fill="#b98b5e"/>
      ${eye(39, 54)}${eye(61, 54)}<ellipse cx="50" cy="65" rx="5" ry="3.5" fill="${INK}"/>${smile(72)}` },
    코알라: { shirt: "#3a3f48", face: `
      <circle cx="25" cy="42" r="14" fill="#9aa0a6" stroke="${INK}" stroke-width="2.5"/><circle cx="25" cy="42" r="7" fill="#e6e8ea"/>
      <circle cx="75" cy="42" r="14" fill="#9aa0a6" stroke="${INK}" stroke-width="2.5"/><circle cx="75" cy="42" r="7" fill="#e6e8ea"/>
      <ellipse cx="50" cy="60" rx="28" ry="27" fill="#9aa0a6" stroke="${INK}" stroke-width="2.5"/>
      ${eye(39, 55)}${eye(61, 55)}<rect x="44" y="58" width="12" height="16" rx="6" fill="${INK}"/>` },
  };
  const UNKNOWN = { shirt: "#1b1e28", bg: "#5a5f6b", face: `
      <ellipse cx="50" cy="58" rx="27" ry="29" fill="#1b1e28"/>
      <text x="50" y="72" text-anchor="middle" font-size="42" font-weight="900" fill="#e5484d" font-family="sans-serif">?</text>` };

  return function portraitSvg(animal) {
    const p = FACES[animal] || UNKNOWN;
    const bg = p.bg || "#cfe0ea";
    return `<svg viewBox="0 0 100 120" role="img" aria-label="${animal || "미등록"} 증명사진">
      <rect width="100" height="120" fill="${bg}"/>
      <path d="M8 120 C10 96 28 88 50 88 C72 88 90 96 92 120 Z" fill="${p.shirt}" stroke="${INK}" stroke-width="2.5"/>
      <path d="M40 89 L50 102 L60 89 Z" fill="#f2f0ea" stroke="${INK}" stroke-width="1.5"/>
      ${p.face}
    </svg>`;
  };
})();

// ============================================================
// Pixel — 도트(픽셀) 그래픽 도우미
//  - Pixel.replace(svg, unit): 화면의 <svg> 그림을 진짜 도트 그림(캔버스)으로 바꿔 끼운다.
//      작은 캔버스에 그린 뒤 ① 반투명 가장자리를 없애고 ② 색을 그림에 쓰인 색으로만 맞춰(팔레트) 각지게 만든다.
//      unit = SVG 몇 칸이 도트 하나가 될지 (클수록 도트가 굵다).
//      그림 속 글자(<text>)는 그림에서 빼고, 도트 그림 위에 보통 글자(HTML)로 올린다.
//  - portraitPx(동물, 주민 key) → 도트 증명사진 <img> 글자 (책 · 코르크 보드 · 전화 창)
//  - 화면 곳곳의 무늬(코르크 · 나무 책상 · 벽 · 종이 · 금속)도 도트 타일로 만들어 CSS 변수(--tex-…)로 넘긴다.
// ============================================================
const Pixel = (() => {
  const NS = "http://www.w3.org/2000/svg";

  const hexes = (txt) => {
    const out = new Set(["#000000", "#ffffff"]);
    (txt.match(/#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b/g) || []).forEach((h) => {
      if (h.length === 4) h = "#" + h[1] + h[1] + h[2] + h[2] + h[3] + h[3];
      out.add(h.toLowerCase());
    });
    return [...out].map((h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]);
  };

  // 반투명 가장자리 → 완전 투명/불투명, 색 → 팔레트에서 가장 가까운 색 (번진 색이 없는 진짜 도트)
  function crisp(c, palette) {
    const g = c.getContext("2d"), img = g.getImageData(0, 0, c.width, c.height), d = img.data, memo = new Map();
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 110) { d[i + 3] = 0; continue; }
      d[i + 3] = 255;
      const key = (d[i] << 16) | (d[i + 1] << 8) | d[i + 2];
      let best = memo.get(key);
      if (!best) {
        let bd = Infinity;
        palette.forEach((p) => { const dd = (p[0] - d[i]) ** 2 + (p[1] - d[i + 1]) ** 2 + (p[2] - d[i + 2]) ** 2; if (dd < bd) { bd = dd; best = p; } });
        memo.set(key, best);
      }
      d[i] = best[0]; d[i + 1] = best[1]; d[i + 2] = best[2];
    }
    g.putImageData(img, 0, 0);
    return c;
  }

  // SVG 글자 → 작은 도트 캔버스 (Promise)
  function rasterize(svgText, w, h) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const c = document.createElement("canvas");
        c.width = w; c.height = h;
        c.getContext("2d").drawImage(img, 0, 0, w, h);
        resolve(crisp(c, hexes(svgText)));
      };
      img.onerror = () => resolve(null);
      img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svgText);
    });
  }

  function replace(svg, unit) {
    if (!svg || !svg.viewBox || !svg.viewBox.baseVal) return;
    const vb = svg.viewBox.baseVal, u = unit || 3.5;
    const w = Math.max(8, Math.round(vb.width / u)), h = Math.max(8, Math.round(vb.height / u));
    const clone = svg.cloneNode(true);
    const texts = [...svg.querySelectorAll("text")];
    clone.querySelectorAll("text").forEach((t) => t.remove());
    clone.setAttribute("xmlns", NS);
    clone.setAttribute("width", vb.width);
    clone.setAttribute("height", vb.height);
    clone.removeAttribute("class"); clone.removeAttribute("style");
    rasterize(new XMLSerializer().serializeToString(clone), w, h).then((c) => {
      if (!c || !svg.parentNode) return;
      c.className = ((svg.getAttribute("class") || "") + " px").trim();
      if (svg.id) c.id = svg.id;
      ["role", "aria-label", "aria-hidden"].forEach((a) => { if (svg.hasAttribute(a)) c.setAttribute(a, svg.getAttribute(a)); });
      svg.replaceWith(c);
      if (!texts.length) return;
      // 글자는 그림이 아니라 보통 글자(HTML)로: 캔버스와 같은 자리 · 같은 크기의 상자를 겹치고 그 안에 놓는다
      const over = document.createElement("div");
      over.className = "px-text";
      over.setAttribute("aria-hidden", "true");
      const spans = texts.map((t) => {
        const sp = document.createElement("span");
        sp.textContent = t.textContent;
        const x = Number(t.getAttribute("x")) - vb.x, y = Number(t.getAttribute("y")) - vb.y;
        const anchor = t.getAttribute("text-anchor") || "start";
        sp.style.left = (x / vb.width) * 100 + "%";
        sp.style.top = (y / vb.height) * 100 + "%";
        sp.style.transform = `translate(${anchor === "middle" ? "-50%" : anchor === "end" ? "-100%" : "0"}, -82%)`;
        sp.style.color = t.getAttribute("fill") || "#000";
        sp.style.fontWeight = t.getAttribute("font-weight") || "400";
        if (t.getAttribute("font-family")) sp.style.fontFamily = t.getAttribute("font-family");
        sp.dataset.size = t.getAttribute("font-size") || "10";
        over.appendChild(sp);
        return sp;
      });
      c.after(over);
      const sync = () => {
        over.style.left = c.offsetLeft + "px"; over.style.top = c.offsetTop + "px";
        over.style.width = c.offsetWidth + "px"; over.style.height = c.offsetHeight + "px";
        const k = c.offsetHeight / vb.height;
        spans.forEach((sp) => { sp.style.fontSize = Number(sp.dataset.size) * k + "px"; });
      };
      sync();
      if (typeof ResizeObserver === "function") new ResizeObserver(sync).observe(c);
      window.addEventListener("resize", sync);
    });
  }

  // 증명사진: 동물마다, 그리고 털색이 다른 주민(LOOKS)마다 한 번만 도트로 그려 둔다
  const cache = {};
  const ANIMALS = ["햄스터", "토끼", "게코도마뱀", "고양이", "오소리", "사슴", "고슴도치", "염소", "카피바라", "곰", "코알라", "펭귄", ""];
  const keyOf = (animal, who) => (!ANIMALS.includes(animal) ? "" : LOOKS[who] ? who : animal);
  ANIMALS.map((a) => [a]).concat(RESIDENTS.filter((x) => LOOKS[x.key]).map((x) => [x.animal, x.key])).forEach(([animal, who]) => {
    const a = keyOf(animal, who);
    const svg = portraitSvg(animal || null).replace(/#[0-9a-f]{6}/g, lookOf(who)).replace("<svg ", `<svg xmlns="${NS}" width="100" height="120" `);
    rasterize(svg, 34, 41).then((c) => {
      if (!c) return;
      cache[a] = c.toDataURL();
      document.querySelectorAll(`img.portrait-px[data-animal="${a}"]`).forEach((im) => { im.src = cache[a]; });
    });
  });
  function portrait(animal, who) {
    const key = keyOf(animal, who);
    return `<img class="px portrait-px" data-animal="${key}" alt="${animal || "미등록"} 증명사진" src="${cache[key] || ""}">`;
  }

  // ---- 도트 무늬 타일 (CSS 배경으로 쓴다) ----
  function tile(name, w, h, draw) {
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    const g = c.getContext("2d");
    let seed = name.length * 977 + w * 31;
    const r = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
    draw(g, r, w, h);
    document.documentElement.style.setProperty("--tex-" + name, `url(${c.toDataURL()})`);
  }
  const dots = (g, r, w, h, n, colors) => { for (let i = 0; i < n; i++) { g.fillStyle = colors[(r() * colors.length) | 0]; g.fillRect((r() * w) | 0, (r() * h) | 0, 1, 1); } };
  tile("cork", 16, 16, (g, r, w, h) => {
    g.fillStyle = "#a8774a"; g.fillRect(0, 0, w, h);
    dots(g, r, w, h, 70, ["#8a5d35", "#c49262", "#6e4628", "#b5845a"]);
  });
  tile("wood", 48, 16, (g, r, w, h) => {
    g.fillStyle = "#4a3526"; g.fillRect(0, 0, w, h);
    g.fillStyle = "#3e2c1f"; g.fillRect(0, 5, w, 2); g.fillRect(0, 12, w, 1);
    for (let i = 0; i < 14; i++) { g.fillStyle = r() > 0.5 ? "#55402e" : "#35261b"; g.fillRect((r() * w) | 0, (r() * h) | 0, 2 + ((r() * 6) | 0), 1); }
    g.fillStyle = "#2a1d14"; g.fillRect(w - 1, 0, 1, h); g.fillRect(0, h - 1, w, 1);
  });
  tile("wall", 16, 16, (g, r, w, h) => {
    g.fillStyle = "#1b2132"; g.fillRect(0, 0, w, h);
    dots(g, r, w, h, 18, ["#202739", "#171c2b"]);
    g.fillStyle = "#151a28"; g.fillRect(15, 0, 1, 16);
  });
  tile("noise", 16, 16, (g, r, w, h) => { dots(g, r, w, h, 26, ["rgba(0,0,0,.07)", "rgba(255,255,255,.12)", "rgba(90,60,20,.08)"]); });
  tile("metal", 8, 8, (g, r, w, h) => {
    g.fillStyle = "#2b2f38"; g.fillRect(0, 0, w, h);
    dots(g, r, w, h, 10, ["#323744", "#252830", "#383d4a"]);
  });

  return { replace, portrait };
})();
const portraitPx = Pixel.portrait;
