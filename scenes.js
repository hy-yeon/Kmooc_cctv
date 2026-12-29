// ============================================================
// scenes.js — 아파트 CCTV 6대 (PS1 레트로 스타일)
//  카메라는 움직이지 않는다. ◀ ▶ 로 보는 카메라(구역)를 바꾼다: B1 · 1F · 2F · 3F · 4F · 5F
//  사건이 뜨면 그 구역에 사건 배우(동물 · 물건)가 나타나고, 화면에서 눌러야 조사가 시작된다.
//  - CctvView.init(container) → CctvView.show("3F") → CctvView.addActor("E09", "3F")
//  - CctvView.pick(x, y) → 누른 사건 id (없으면 null),  removeActor(id) 로 치운다
//  - 몇몇 사건은 화면을 보고 있으면 갑자기 튀어나온다 (onScare 로 game.js 에 알린다)
//  - three.js 로 로우폴리 공간과 동물을 그리고, 저해상도로 렌더링해 크게 늘린다.
//    꼭짓점 떨림(vertex snapping), 픽셀 텍스처(NearestFilter), 낮은 프레임(20fps)
//  - WebGL 을 못 쓰는 환경이면 조용히 포기한다 (게임은 자막만으로도 진행된다)
// ============================================================

const CctvView = (() => {
  const W = 320, H = 180, FPS = 20, LAMP = 1.2, WALL = 0xa8a08c;      // W,H: 꼭짓점 떨림 격자의 기준 해상도
  let renderer = null, scene = null, camera = null;
  let running = false, last = 0, acc = 0, time = 0, ok = false, host = null;
  let current = "1F";
  const rooms = {};                                    // 카메라 id → { group, actors, doors, extra }
  const actors = {};                                   // 사건 id → { cam, group, update, targets, force, dwell }
  let lamps = [];

  // 카메라: 공간 앞쪽에서 뒷벽을 바라본다 (fit 에서 공간 전체가 보이도록 거리를 맞춘다)
  const CAM = { y: 3.1, lookY: 1.15, lookZ: 0.3, fov: 34 };
  let camZ = 13;

  // ---------- 재료 / 도형 도우미 ----------
  // PS1 느낌: 화면 좌표를 거친 격자에 맞춰 꼭짓점이 덜덜 떨리게 한다
  function ps1(material) {
    material.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader.replace(
        "#include <project_vertex>",
        `#include <project_vertex>
         if (gl_Position.w > 0.0) {
           vec4 sp = gl_Position;
           sp.xyz /= sp.w;
           sp.xy = floor(sp.xy * vec2(${(W / 2).toFixed(1)}, ${(H / 2).toFixed(1)}) + 0.5) / vec2(${(W / 2).toFixed(1)}, ${(H / 2).toFixed(1)});
           sp.xyz *= sp.w;
           gl_Position = sp;
         }`
      );
    };
    return material;
  }
  const lambert = (color, extra) => ps1(new THREE.MeshLambertMaterial(Object.assign({ color }, extra || {})));
  const basic = (color, extra) => ps1(new THREE.MeshBasicMaterial(Object.assign({ color }, extra || {})));

  // 면이 각져 보이도록 (플랫 셰이딩)
  function flat(geo) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    g.computeVertexNormals();
    return g;
  }
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const ball = (r, detail) => flat(new THREE.IcosahedronGeometry(r, detail || 0));
  const cone = (r, h, seg) => flat(new THREE.ConeGeometry(r, h, seg || 4));
  const cyl = (rt, rb, h, seg) => flat(new THREE.CylinderGeometry(rt, rb, h, seg || 6));

  function put(parent, geo, material, x, y, z, sx, sy, sz) {
    const m = new THREE.Mesh(geo, material);
    m.position.set(x || 0, y || 0, z || 0);
    if (sx !== undefined) m.scale.set(sx, sy === undefined ? sx : sy, sz === undefined ? sx : sz);
    parent.add(m);
    return m;
  }

  // 작은 캔버스에 그린 픽셀 텍스처
  function pixelTexture(w, h, draw) {
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    draw(c.getContext("2d"), w, h);
    const t = new THREE.CanvasTexture(c);
    t.magFilter = THREE.NearestFilter;
    t.minFilter = THREE.NearestFilter;
    t.generateMipmaps = false;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  }

  function rand(seed) {              // 장면마다 같은 무늬가 나오도록 하는 간단한 난수
    let s = seed;
    return () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; };
  }

  // ---------- 동물 (전부 +z, 즉 카메라 쪽을 본다) ----------
  const BLACK = 0x141414;

  function eyes(parent, x, y, z, size) {
    const m = basic(BLACK);
    return [put(parent, box(size, size, size * 0.5), m, -x, y, z), put(parent, box(size, size, size * 0.5), m, x, y, z)];
  }

  function hamster(who) {
    const g = new THREE.Group(), look = lookOf(who);
    const fur = lambert(look("#d9a066")), cream = lambert(look("#f3e3c3")), pink = lambert(0xe8a0a0);
    const body = new THREE.Group(); g.add(body);
    put(body, ball(0.3), fur, 0, 0.28, 0, 1.05, 0.9, 1.25);
    put(body, ball(0.2), cream, 0, 0.2, 0.22, 1.1, 0.8, 0.9);                 // 배·볼
    put(body, box(0.09, 0.1, 0.04), pink, -0.15, 0.55, 0.12);                 // 귀
    put(body, box(0.09, 0.1, 0.04), pink, 0.15, 0.55, 0.12);
    eyes(body, 0.11, 0.37, 0.33, 0.05);
    put(body, box(0.05, 0.04, 0.04), pink, 0, 0.3, 0.4);                      // 코
    [[-0.16, 0.2], [0.16, 0.2], [-0.16, -0.18], [0.16, -0.18]].forEach(([x, z]) => put(g, box(0.08, 0.06, 0.1), pink, x, 0.03, z));
    g.userData.body = body;
    return g;
  }

  function penguin() {
    const g = new THREE.Group();
    const dark = lambert(0x2b3040), white = lambert(0xf4f1ea), orange = lambert(0xf2a33a);
    const body = new THREE.Group(); g.add(body);
    put(body, ball(0.3), dark, 0, 0.45, 0, 0.9, 1.45, 0.8);                    // 몸통
    put(body, ball(0.22), white, 0, 0.4, 0.12, 0.9, 1.4, 0.7);                 // 흰 배
    put(body, box(0.07, 0.3, 0.2), dark, -0.3, 0.45, 0);                       // 날개
    put(body, box(0.07, 0.3, 0.2), dark, 0.3, 0.45, 0);
    eyes(body, 0.1, 0.72, 0.22, 0.05);
    const beak = put(body, cone(0.06, 0.14, 4), orange, 0, 0.66, 0.3); beak.rotation.x = Math.PI / 2;
    put(g, box(0.14, 0.04, 0.2), orange, -0.1, 0.02, 0.06); put(g, box(0.14, 0.04, 0.2), orange, 0.1, 0.02, 0.06);
    g.userData.body = body;
    return g;
  }

  function gecko() {
    const g = new THREE.Group();
    const skin = lambert(0x7fb069), belly = lambert(0xd6e6a5), dark = lambert(0x4d7a45);
    const body = new THREE.Group(); g.add(body);
    put(body, cyl(0.15, 0.2, 0.75, 5), skin, 0, 0.82, 0);
    put(body, box(0.2, 0.55, 0.05), belly, 0, 0.8, 0.16);
    const head = put(body, ball(0.24), skin, 0, 1.36, 0.05, 1.15, 0.8, 1.2);
    put(head, ball(0.08), basic(0xf2c14e), -0.17, 0.08, 0.12);                // 큰 눈
    put(head, ball(0.08), basic(0xf2c14e), 0.17, 0.08, 0.12);
    put(head, box(0.03, 0.1, 0.03), basic(BLACK), -0.18, 0.08, 0.2);
    put(head, box(0.03, 0.1, 0.03), basic(BLACK), 0.18, 0.08, 0.2);
    put(body, cyl(0.34, 0.34, 0.03, 8), lambert(0x1b1b1b), 0, 1.56, 0.03);    // 중절모
    put(body, cyl(0.17, 0.19, 0.18, 6), lambert(0x1b1b1b), 0, 1.66, 0.03);
    put(body, cyl(0.175, 0.195, 0.04, 6), lambert(0xe6e6e6), 0, 1.6, 0.03);
    const tail = put(body, cone(0.1, 0.9, 4), dark, 0, 0.42, -0.4);
    tail.rotation.x = -2.1;
    const arms = [-1, 1].map((s) => {
      const p = new THREE.Group(); p.position.set(s * 0.2, 1.1, 0); body.add(p);
      put(p, box(0.07, 0.4, 0.07), skin, 0, -0.2, 0);
      put(p, box(0.1, 0.08, 0.1), basic(0xf5f5f5), 0, -0.42, 0);              // 흰 장갑
      return p;
    });
    const legs = [-1, 1].map((s) => {
      const p = new THREE.Group(); p.position.set(s * 0.1, 0.46, 0); g.add(p);
      put(p, box(0.08, 0.42, 0.08), skin, 0, -0.21, 0);
      put(p, box(0.1, 0.06, 0.2), lambert(0x1b1b1b), 0, -0.43, 0.05);
      return p;
    });
    g.userData = { body, arms, legs, tail };
    return g;
  }

  function cubeCat() {
    const g = new THREE.Group();
    const fur = lambert(0xe08a3c), light = lambert(0xf6d7a8), pink = lambert(0xe8a0a0);
    const stripes = pixelTexture(16, 16, (c) => {
      c.fillStyle = "#e08a3c"; c.fillRect(0, 0, 16, 16);
      c.fillStyle = "#b9652a"; [2, 6, 10].forEach((y) => c.fillRect(0, y, 16, 2));
    });
    const body = new THREE.Group(); g.add(body);
    put(body, box(0.9, 0.9, 0.9), lambert(0xffffff, { map: stripes }), 0, 0.5, 0);
    put(body, box(0.5, 0.34, 0.02), light, 0, 0.36, 0.46);                    // 주둥이 주변
    put(body, cone(0.16, 0.24, 4), fur, -0.3, 1.06, 0.25);                    // 귀
    put(body, cone(0.16, 0.24, 4), fur, 0.3, 1.06, 0.25);
    const lids = [put(body, box(0.15, 0.13, 0.02), basic(0x9be564), -0.2, 0.62, 0.46), put(body, box(0.15, 0.13, 0.02), basic(0x9be564), 0.2, 0.62, 0.46)];
    put(body, box(0.04, 0.12, 0.02), basic(BLACK), -0.2, 0.62, 0.475);
    put(body, box(0.04, 0.12, 0.02), basic(BLACK), 0.2, 0.62, 0.475);
    put(body, box(0.08, 0.06, 0.03), pink, 0, 0.46, 0.475);
    [-1, 1].forEach((s) => [0.42, 0.36].forEach((y, i) => {
      const w = put(body, box(0.3, 0.012, 0.012), basic(0xffffff), s * 0.33, y, 0.47);
      w.rotation.z = s * (i ? -0.15 : 0.15);
    }));
    [-0.25, 0.25].forEach((x) => put(body, box(0.2, 0.1, 0.12), light, x, 0.1, 0.44));
    const tail = new THREE.Group(); tail.position.set(0.3, 0.9, -0.3); body.add(tail);
    put(tail, box(0.1, 0.5, 0.1), fur, 0, 0.25, 0);
    put(tail, box(0.1, 0.12, 0.1), light, 0, 0.55, 0);
    // 유리 상자 (희미하게 — 데이터를 봐야 "아, 상자구나" 하고 알 수 있을 정도)
    const glass = new THREE.Group(); glass.position.set(0, 0.52, 0); g.add(glass);
    put(glass, box(1.04, 1.04, 1.04), basic(0xbfe6ff, { transparent: true, opacity: 0.1, depthWrite: false }));
    glass.add(new THREE.LineSegments(new THREE.EdgesGeometry(box(1.04, 1.04, 1.04)), new THREE.LineBasicMaterial({ color: 0xd8f1ff, transparent: true, opacity: 0.55 })));
    g.userData = { body, tail, lids };
    return g;
  }

  function hedgehog() {
    const g = new THREE.Group();
    const neon = basic(0x39ff14);
    const body = new THREE.Group(); g.add(body);
    put(body, ball(0.42, 1), lambert(0x2e5a2a, { emissive: 0x1f8f12 }), 0, 0.42, -0.05, 1, 0.85, 1.25);
    const r = rand(42);
    for (let i = 0; i < 34; i++) {                                            // 가시
      const a = r() * Math.PI * 2, up = 0.25 + r() * 1.2;
      const dir = new THREE.Vector3(Math.cos(a) * Math.sin(up), Math.cos(up) + 0.25, Math.sin(a) * Math.sin(up) - 0.25).normalize();
      const s = put(body, cone(0.06, 0.34, 4), neon, dir.x * 0.4, 0.42 + dir.y * 0.36, -0.05 + dir.z * 0.5);
      s.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    }
    const face = put(body, cone(0.2, 0.42, 5), lambert(0xe9d3a8), 0, 0.32, 0.55);
    face.rotation.x = Math.PI / 2;
    put(body, box(0.07, 0.07, 0.07), basic(BLACK), 0, 0.32, 0.77);
    eyes(body, 0.11, 0.42, 0.52, 0.06);
    [[-0.2, 0.25], [0.2, 0.25], [-0.2, -0.3], [0.2, -0.3]].forEach(([x, z]) => put(g, box(0.1, 0.08, 0.14), lambert(0xe9d3a8), x, 0.04, z));
    const glow = new THREE.PointLight(0x39ff14, 1.6, 6, 1.4);
    glow.position.set(0, 0.8, 0.2); g.add(glow);
    g.userData = { body, neon, glow };
    return g;
  }

  function koala() {
    const g = new THREE.Group();
    const fur = lambert(0x9aa0a6), light = lambert(0xe6e8ea);
    const body = new THREE.Group(); g.add(body);
    put(body, ball(0.42), fur, 0, 0.52, 0, 1, 1.1, 0.9);
    put(body, ball(0.26), light, 0, 0.48, 0.24, 1, 1.1, 0.6);
    const head = new THREE.Group(); head.position.set(0, 1.12, 0.05); body.add(head);
    put(head, ball(0.34), fur, 0, 0, 0, 1.15, 0.95, 1);
    put(head, ball(0.2), fur, -0.4, 0.2, -0.02);
    put(head, ball(0.2), fur, 0.4, 0.2, -0.02);
    put(head, ball(0.11), light, -0.4, 0.2, 0.08);
    put(head, ball(0.11), light, 0.4, 0.2, 0.08);
    put(head, box(0.16, 0.22, 0.1), basic(BLACK), 0, -0.04, 0.32);            // 큰 코
    eyes(head, 0.17, 0.08, 0.3, 0.06);
    const legs = [-1, 1].map((s) => {
      const p = new THREE.Group(); p.position.set(s * 0.2, 0.22, 0); g.add(p);
      put(p, box(0.18, 0.24, 0.2), fur, 0, -0.1, 0);
      return p;
    });
    [-1, 1].forEach((s) => put(body, box(0.14, 0.42, 0.16), fur, s * 0.46, 0.6, 0.05));
    g.userData = { body, legs };
    return g;
  }

  function cat(who) {
    const g = new THREE.Group(), look = lookOf(who);
    const fur = lambert(look("#e08a3c")), light = lambert(look("#f6d7a8")), dk = lambert(look("#b9652a")), pink = lambert(0xe8a0a0);
    const body = new THREE.Group(); g.add(body);
    put(body, ball(0.34), fur, 0, 0.5, 0, 1, 1.15, 0.85);
    put(body, ball(0.2), light, 0, 0.44, 0.2, 1, 1.1, 0.6);
    [0.78, 0.6, 0.42].forEach((y) => put(body, box(0.5, 0.05, 0.02), dk, 0, y, 0.3));              // 줄무늬
    const head = new THREE.Group(); head.position.set(0, 1.1, 0.05); body.add(head);
    put(head, ball(0.27), fur, 0, 0, 0, 1.15, 0.95, 1);
    put(head, cone(0.1, 0.22, 4), fur, -0.2, 0.3, 0); put(head, cone(0.1, 0.22, 4), fur, 0.2, 0.3, 0);
    put(head, box(0.14, 0.1, 0.1), light, 0, -0.08, 0.24);
    put(head, box(0.05, 0.04, 0.03), pink, 0, -0.03, 0.3);
    [-1, 1].forEach((s) => { put(head, box(0.07, 0.07, 0.03), basic(0x9be564), s * 0.12, 0.06, 0.26); put(head, box(0.02, 0.07, 0.03), basic(BLACK), s * 0.12, 0.06, 0.28); });
    const tail = put(body, box(0.09, 0.7, 0.09), fur, 0, 0.45, -0.38); tail.rotation.x = -0.7;
    const legs = [-1, 1].map((s) => { const p = new THREE.Group(); p.position.set(s * 0.17, 0.22, 0); g.add(p); put(p, box(0.12, 0.26, 0.14), dk, 0, -0.1, 0); return p; });
    [-1, 1].forEach((s) => put(body, box(0.09, 0.34, 0.1), fur, s * 0.36, 0.6, 0.12));
    g.userData = { body, head, legs, tail };
    return g;
  }

  function fox() {
    const g = new THREE.Group();
    const fur = lambert(0xd9782f), white = lambert(0xf3ece0), dark = lambert(0x2a1d16);
    const body = new THREE.Group(); g.add(body);
    put(body, ball(0.36), fur, 0, 0.5, 0, 1, 1.15, 0.85);
    put(body, ball(0.22), white, 0, 0.46, 0.2, 1, 1.1, 0.6);
    const head = new THREE.Group(); head.position.set(0, 1.12, 0.05); body.add(head);
    put(head, ball(0.28), fur, 0, 0, 0, 1.15, 0.9, 1);
    put(head, box(0.16, 0.13, 0.22), white, 0, -0.08, 0.26);
    put(head, box(0.06, 0.05, 0.05), basic(BLACK), 0, -0.03, 0.38);
    put(head, cone(0.11, 0.32, 4), fur, -0.2, 0.32, 0);
    put(head, cone(0.11, 0.32, 4), fur, 0.2, 0.32, 0);
    eyes(head, 0.12, 0.06, 0.26, 0.04);
    const tail = put(body, cone(0.2, 0.8, 5), fur, 0, 0.3, -0.5); tail.rotation.x = -2.0;
    put(body, box(0.5, 0.38, 0.03), lambert(0xe8e4d8), 0, 0.62, 0.4);                    // 신문
    const legs = [-1, 1].map((s) => {
      const p = new THREE.Group(); p.position.set(s * 0.18, 0.22, 0); g.add(p);
      put(p, box(0.14, 0.24, 0.18), dark, 0, -0.1, 0);
      return p;
    });
    [-1, 1].forEach((s) => put(body, box(0.1, 0.36, 0.12), fur, s * 0.4, 0.62, 0.15));
    g.userData = { body, head, legs, tail };
    return g;
  }

  function deer() {
    const g = new THREE.Group();
    const fur = lambert(0xa9713f), light = lambert(0xe9d6b4), horn = lambert(0xd8c9a0);
    const body = new THREE.Group(); g.add(body);
    put(body, box(0.55, 0.55, 1.1), fur, 0, 1.05, 0);                         // 몸통
    put(body, box(0.4, 0.2, 0.7), light, 0, 0.8, 0);                          // 배
    put(body, box(0.12, 0.14, 0.1), light, 0, 1.2, -0.58);                    // 꼬리
    const neck = put(body, box(0.26, 0.6, 0.28), fur, 0, 1.5, 0.48);
    neck.rotation.x = 0.35;
    const head = new THREE.Group(); head.position.set(0, 1.86, 0.68); body.add(head);
    put(head, box(0.32, 0.3, 0.42), fur);
    put(head, box(0.22, 0.18, 0.2), light, 0, -0.06, 0.28);                   // 주둥이
    put(head, box(0.1, 0.09, 0.08), basic(0xe5484d), 0, -0.02, 0.4);          // 빨간 코 (루돌)
    eyes(head, 0.13, 0.05, 0.2, 0.06);
    put(head, box(0.1, 0.16, 0.05), fur, -0.22, 0.14, -0.1);                  // 귀
    put(head, box(0.1, 0.16, 0.05), fur, 0.22, 0.14, -0.1);
    [-1, 1].forEach((s) => {                                                  // 뿔
      const a = put(head, box(0.05, 0.42, 0.05), horn, s * 0.12, 0.36, -0.05);
      a.rotation.z = -s * 0.3;
      const b1 = put(head, box(0.05, 0.22, 0.05), horn, s * 0.26, 0.46, -0.05);
      b1.rotation.z = -s * 1.0;
      const b2 = put(head, box(0.05, 0.18, 0.05), horn, s * 0.12, 0.56, 0.06);
      b2.rotation.x = 0.8;
    });
    const legs = [[-0.2, 0.42], [0.2, 0.42], [-0.2, -0.42], [0.2, -0.42]].map(([x, z]) => {
      const p = new THREE.Group(); p.position.set(x, 0.8, z); g.add(p);
      put(p, box(0.11, 0.72, 0.11), fur, 0, -0.36, 0);
      put(p, box(0.12, 0.1, 0.12), lambert(0x2a211a), 0, -0.76, 0);
      return p;
    });
    g.userData = { body, head, legs };
    return g;
  }

  const breathe = (group, t, amount) => {
    const b = group.userData.body;
    if (b) b.scale.y = 1 + Math.sin(t * 2.4) * (amount || 0.03);
  };

  // ---------- 새 동물 · 물건 ----------
  function capybara(who) {
    const g = new THREE.Group(), look = lookOf(who);
    const fur = lambert(look("#9a6b45")), dark = lambert(look("#7a5235"));
    const body = new THREE.Group(); g.add(body);
    put(body, box(1.2, 0.62, 0.7), fur, 0, 0.36, 0);
    const head = new THREE.Group(); head.position.set(0.72, 0.52, 0); body.add(head);
    put(head, box(0.5, 0.42, 0.46), fur);
    put(head, box(0.26, 0.3, 0.4), dark, 0.32, -0.05, 0);                    // 뭉툭한 코
    put(head, box(0.08, 0.08, 0.08), dark, -0.1, 0.25, -0.14);               // 귀
    put(head, box(0.08, 0.08, 0.08), dark, -0.1, 0.25, 0.14);
    const lids = [put(head, box(0.1, 0.025, 0.02), basic(BLACK), 0.12, 0.08, 0.235), put(head, box(0.1, 0.025, 0.02), basic(BLACK), 0.12, 0.08, -0.235)];
    g.userData = { body, head, lids };
    return g;
  }

  // 서 있는 곰 (상자를 안고 걷는다)
  function standBear() {
    const g = new THREE.Group();
    const fur = lambert(0x6b4226), light = lambert(0xb98b5e);
    const body = new THREE.Group(); g.add(body);
    put(body, ball(0.62), fur, 0, 1.25, 0, 1, 1.25, 0.85);
    put(body, ball(0.4), light, 0, 1.2, 0.3, 1, 1.2, 0.5);
    const head = new THREE.Group(); head.position.set(0, 2.25, 0.05); body.add(head);
    put(head, ball(0.4), fur);
    put(head, ball(0.13), fur, -0.3, 0.3, 0);
    put(head, ball(0.13), fur, 0.3, 0.3, 0);
    put(head, box(0.3, 0.2, 0.22), light, 0, -0.1, 0.33);
    put(head, box(0.1, 0.07, 0.05), basic(BLACK), 0, -0.04, 0.45);
    eyes(head, 0.15, 0.08, 0.35, 0.06);
    const legs = [-1, 1].map((s) => {
      const p = new THREE.Group(); p.position.set(s * 0.28, 0.55, 0); g.add(p);
      put(p, box(0.3, 0.55, 0.32), fur, 0, -0.27, 0);
      return p;
    });
    [-1, 1].forEach((s) => { const a = put(body, box(0.22, 0.6, 0.22), fur, s * 0.5, 1.45, 0.3); a.rotation.x = -1.2; });
    g.userData = { body, head, legs };
    return g;
  }

  // 의문의 그림자: 검은 사람 모양 + 빨간 눈
  function shadowMan() {
    const g = new THREE.Group();
    const dark = basic(0x020203, { transparent: true, opacity: 0.92 });
    const body = new THREE.Group(); g.add(body);
    put(body, box(0.62, 1.5, 0.22), dark, 0, 0.95, 0);
    put(body, ball(0.3, 1), dark, 0, 1.95, 0);
    [-1, 1].forEach((s) => { const a = put(body, box(0.14, 1.1, 0.14), dark, s * 0.42, 1.05, 0); a.rotation.z = s * 0.08; });
    const glow = basic(0xff2a2a);
    const eyesM = [put(body, box(0.08, 0.04, 0.04), glow, -0.1, 1.98, 0.27), put(body, box(0.08, 0.04, 0.04), glow, 0.1, 1.98, 0.27)];
    g.userData = { body, dark, eyesM };
    return g;
  }

  function cardboardMat() {
    return lambert(0xffffff, { map: pixelTexture(16, 16, (g) => {
      g.fillStyle = "#b98a55"; g.fillRect(0, 0, 16, 16);
      g.fillStyle = "#9c7040"; g.fillRect(0, 0, 16, 1); g.fillRect(0, 15, 16, 1); g.fillRect(0, 0, 1, 16); g.fillRect(15, 0, 1, 16);
      g.fillStyle = "#e3cfa0"; g.fillRect(6, 0, 4, 16);
    }) });
  }

  // 글자 표지판 (호수판 · 안내판)
  function sign(parent, text, x, y, z, w, h, bg, fg) {
    const pw = 96, ph = Math.max(20, Math.round((pw * h) / w));
    const tex = pixelTexture(pw, ph, (g) => {
      g.fillStyle = bg || "#d9d2b0"; g.fillRect(0, 0, pw, ph);
      g.fillStyle = fg || "#1c211f"; g.fillRect(0, 0, pw, 2); g.fillRect(0, ph - 2, pw, 2); g.fillRect(0, 0, 2, ph); g.fillRect(pw - 2, 0, 2, ph);
      g.font = `bold ${Math.round(ph * 0.62)}px sans-serif`; g.textAlign = "center"; g.textBaseline = "middle";
      g.fillText(text, pw / 2, ph / 2 + 1);
    });
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    return put(parent, new THREE.PlaneGeometry(w, h), basic(0xffffff, { map: tex }), x, y, z);
  }

  // ---------- 공용 껍데기: 바닥 · 벽 · 천장 · 등 (x 축으로 -8 ~ 8) ----------
  const HALL = { halfLen: 8, back: -1.2, front: 10, height: 3.3 };
  let floorMat = null, wallMat = null;

  function buildShell() {
    const len = HALL.halfLen * 2, depth = HALL.front - HALL.back, midZ = (HALL.front + HALL.back) / 2;
    const floorTex = pixelTexture(16, 16, (g) => {
      g.fillStyle = "#b8a07c"; g.fillRect(0, 0, 16, 16);
      g.fillStyle = "#9c8463"; g.fillRect(0, 0, 8, 8); g.fillRect(8, 8, 8, 8);
      g.fillStyle = "#cab48f"; g.fillRect(0, 0, 16, 1); g.fillRect(0, 0, 1, 16);
    });
    floorTex.repeat.set(len, depth);
    floorMat = lambert(0x8c7c62, { map: floorTex });
    const floor = put(scene, new THREE.PlaneGeometry(len, depth), floorMat, 0, 0, midZ);
    floor.rotation.x = -Math.PI / 2;

    const wallTex = pixelTexture(16, 32, (g) => {
      const r = rand(7);
      g.fillStyle = "#e6d9b8"; g.fillRect(0, 0, 16, 32);
      for (let i = 0; i < 60; i++) { g.fillStyle = r() > 0.5 ? "#eee2c4" : "#dacba6"; g.fillRect((r() * 16) | 0, (r() * 32) | 0, 1, 1); }
      g.fillStyle = "#97795a"; g.fillRect(0, 22, 16, 10);
      g.fillStyle = "#806347"; g.fillRect(3, 24, 1, 6); g.fillRect(12, 24, 1, 6); g.fillRect(3, 24, 10, 1);   // 나무 패널 홈
      g.fillStyle = "#bd9c72"; g.fillRect(0, 21, 16, 1);
    });
    wallMat = lambert(WALL, { map: wallTex });
    const backTex = wallTex.clone(); backTex.needsUpdate = true; backTex.repeat.set(len / 2, 1);
    put(scene, new THREE.PlaneGeometry(len, HALL.height), lambert(0xffffff, { map: backTex, color: WALL }), 0, HALL.height / 2, HALL.back).userData.back = true;
    [-1, 1].forEach((side) => {
      const t = wallTex.clone(); t.needsUpdate = true; t.repeat.set(depth / 2, 1);
      const wall = put(scene, new THREE.PlaneGeometry(depth, HALL.height), lambert(WALL, { map: t }), side * HALL.halfLen, HALL.height / 2, midZ);
      wall.rotation.y = -side * Math.PI / 2;
    });
    const ceil = put(scene, new THREE.PlaneGeometry(len, depth), lambert(0x9a8a70), 0, HALL.height, midZ);
    ceil.rotation.x = Math.PI / 2;

    const glowTex = pixelTexture(28, 24, (g) => {                                      // 위에서 아래로 퍼지는 빛 (계단처럼 끊긴 도트)
      for (let y = 0; y < 24; y++) for (let x = 0; x < 28; x++) {
        const v = y / 24, half = 5 + v * 9, a = Math.max(0, 1 - Math.abs(x - 13.5) / half) * (1 - v) * 1.3;
        g.fillStyle = `rgba(255,255,255,${Math.min(1, Math.round(a * 6) / 6)})`; g.fillRect(x, y, 1, 1);
      }
    });
    [-5.5, -1.8, 1.8, 5.5].forEach((x) => {
      const mat = basic(0xfff0c0);
      put(scene, box(0.9, 0.06, 0.35), mat, x, HALL.height - 0.04, 0.6);
      const light = new THREE.PointLight(0xffdfa6, LAMP, 10, 1.2);
      light.position.set(x, 2.6, 0.8);
      scene.add(light);
      lamps.push({ mat, light });
      const pool = put(scene, new THREE.PlaneGeometry(4.2, HALL.height), basic(0xffd48a, { map: glowTex, transparent: true, opacity: 0.26, blending: THREE.AdditiveBlending, depthWrite: false }), x, HALL.height / 2, HALL.back + 0.015);   // 벽에 번지는 불빛
      pool.renderOrder = 1;
    });
    scene.add(new THREE.AmbientLight(0xfff0d4, 0.66));
  }

  // 문 하나 (경첩으로 열린다). 문 그룹을 돌려준다: { x, hinge }
  function door(parent, x, color, label) {
    const g = new THREE.Group();
    g.position.set(x, 0, HALL.back + 0.02);
    put(g, box(1.25, 2.25, 0.1), lambert(0x232a28), 0, 1.12, 0);
    put(g, box(1.0, 2.05, 0.08), basic(0x050505), 0, 1.05, 0.02);              // 문 안쪽 (열리면 보인다)
    const hinge = new THREE.Group(); hinge.position.set(-0.5, 0, 0.07);
    const leaf = put(hinge, box(1.0, 2.05, 0.06), lambert(color || 0x6b4a36), 0.5, 1.05, 0);
    put(leaf, box(0.6, 0.5, 0.02), lambert(0x5a3d2c), 0, 0.45, 0.035);
    put(leaf, box(0.6, 0.5, 0.02), lambert(0x5a3d2c), 0, -0.45, 0.035);
    put(leaf, box(0.06, 0.06, 0.06), lambert(0xc9b26a), 0.38, -0.05, 0.06);
    g.add(hinge);
    if (label) sign(g, label, 0, 2.62, 0.07, 1.1, 0.44);
    parent.add(g);
    return { x, hinge };
  }

  // ---------- 구역(카메라)마다 꾸미기 ----------
  const BUILD = {
    // B1 택배 보관실: 택배가 쌓인 선반 3개 + 철문
    B1(room) {
      const g = room.group, cb = cardboardMat(), r = rand(5);
      [-5.6, -2.3, 1.0].forEach((sx) => {
        const shelf = new THREE.Group(); shelf.position.set(sx, 0, -0.75); g.add(shelf);
        const steel = lambert(0x4a5258);
        [-1.2, 1.2].forEach((px) => put(shelf, box(0.08, 2.5, 0.08), steel, px, 1.25, 0.32));
        [-1.2, 1.2].forEach((px) => put(shelf, box(0.08, 2.5, 0.08), steel, px, 1.25, -0.32));
        [0.1, 0.9, 1.7, 2.45].forEach((y) => put(shelf, box(2.5, 0.05, 0.75), steel, 0, y, 0));
        [0.12, 0.92, 1.72].forEach((y) => {
          let x = -1.05;
          while (x < 1.0) {
            const w = 0.3 + r() * 0.35, h = 0.25 + r() * 0.45;
            if (x + w > 1.15) break;
            const b = put(shelf, box(w, h, 0.5), cb, x + w / 2, y + h / 2 + 0.03, (r() - 0.5) * 0.1);
            b.rotation.y = (r() - 0.5) * 0.2;
            x += w + 0.06;
          }
        });
      });
      room.doors.push(door(g, 5.6, 0x5a646a, "B1 택배실"));
      sign(g, "택배 보관실", -2.3, 2.9, HALL.back + 0.05, 2.4, 0.5, "#2b3a4a", "#e8efe8");
    },
    // 1F 로비: 유리 정문 + 우편함 + 작은 휴게 공간(소파 · 탁자 · 화분)
    "1F"(room) {
      const g = room.group;
      const frame = lambert(0x1c2422);
      put(g, box(3.0, 2.5, 0.1), frame, -5.2, 1.25, HALL.back + 0.02);
      [-5.9, -4.5].forEach((x) => put(g, box(1.3, 2.3, 0.04), basic(0x0b1c2e, { transparent: true, opacity: 0.85 }), x, 1.2, HALL.back + 0.08));
      put(g, box(0.06, 2.3, 0.08), frame, -5.2, 1.2, HALL.back + 0.1);
      sign(g, "정문", -5.2, 2.85, HALL.back + 0.08, 1.2, 0.45, "#2a4a3a", "#e8efe8");
      const boxes = new THREE.Group(); boxes.position.set(-1.2, 0, HALL.back + 0.12); g.add(boxes);   // 우편함
      for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) put(boxes, box(0.42, 0.3, 0.2), lambert(j % 2 ? 0x4a4f48 : 0x575c55), -0.66 + i * 0.44, 1.0 + j * 0.32, 0);
      const sofa = new THREE.Group(); sofa.position.set(3.4, 0, 0.1); g.add(sofa);
      const red = lambert(0x7a2f2a), dred = lambert(0x5a221e);
      put(sofa, box(2.6, 0.45, 0.9), red, 0, 0.32, 0);
      put(sofa, box(2.6, 0.75, 0.25), dred, 0, 0.75, -0.4);
      [-1.35, 1.35].forEach((x) => put(sofa, box(0.25, 0.65, 0.9), dred, x, 0.45, 0));
      put(g, box(1.2, 0.35, 0.6), lambert(0x6b4a36), 3.4, 0.18, 1.5);         // 탁자
      put(g, cyl(0.25, 0.2, 0.5, 6), lambert(0x8a5a3a), 6.6, 0.25, -0.5);       // 화분
      put(g, ball(0.5), lambert(0x3f7a3a), 6.6, 0.95, -0.5, 1, 1.3, 1);
      sign(g, "LOBBY", 3.4, 2.5, HALL.back + 0.05, 2.0, 0.5, "#3a3020", "#f2d58a");
      room.sofa = sofa;
    },
    "2F"(room) { residential(room, 2); },
    "3F"(room) { residential(room, 3); },
    // 4F: 왼쪽은 헬스장(런닝머신 · 벤치 · 아령), 오른쪽은 사우나 문
    "4F"(room) {
      const g = room.group;
      const mat = put(g, box(8, 0.02, 4.5), lambert(0x22262a), -4, 0.01, 1.0);   // 고무 바닥
      mat.userData.deco = true;
      sign(g, "헬스장", -4.2, 2.7, HALL.back + 0.05, 2.0, 0.5, "#20303a", "#9fe3ff");
      const tm = new THREE.Group(); tm.position.set(-5.4, 0, 0.3); g.add(tm);     // 런닝머신
      const beltTex = pixelTexture(8, 16, (c) => { c.fillStyle = "#1a1a1a"; c.fillRect(0, 0, 8, 16); c.fillStyle = "#3a3a3a"; [0, 4, 8, 12].forEach((y) => c.fillRect(0, y, 8, 1)); });
      beltTex.repeat.set(1, 3);
      put(tm, box(0.9, 0.18, 2.0), lambert(0x3a3f48), 0, 0.12, 0);
      put(tm, box(0.7, 0.04, 1.8), lambert(0xffffff, { map: beltTex }), 0, 0.23, 0);
      [-0.42, 0.42].forEach((x) => { const p = put(tm, box(0.06, 1.2, 0.06), lambert(0x6a707a), x, 0.8, -0.85); p.rotation.x = 0.15; });
      put(tm, box(0.9, 0.06, 0.12), lambert(0x6a707a), 0, 1.35, -0.95);
      const panel = put(tm, box(0.6, 0.3, 0.06), basic(0x0a140e), 0, 1.45, -0.98);
      room.treadmill = { group: tm, belt: beltTex, panel, run: false };
      put(g, box(1.6, 0.4, 0.45), lambert(0x2a2d33), -2.4, 0.4, 0.6);           // 벤치
      [-2.4].forEach((x) => { put(g, box(1.4, 0.05, 0.05), lambert(0x9aa0a6), x, 1.1, -0.6); put(g, box(0.1, 0.4, 0.4), lambert(0x14161b), x - 0.7, 1.1, -0.6); put(g, box(0.1, 0.4, 0.4), lambert(0x14161b), x + 0.7, 1.1, -0.6); });
      room.doors.push(door(g, 3.6, 0x8a6a4a, "사우나"));
      for (let i = 0; i < 3; i++) put(g, box(0.5, 0.12, 0.4), lambert(0xe8e4d8), 6.2, 0.9 + i * 0.14, -0.8);   // 수건 선반
      put(g, box(0.7, 1.4, 0.5), lambert(0x6b4a36), 6.2, 0.7, -0.85);
    },
    // 5F 관리사무소: 사무소 문 + 게시판 + 정수기 + 의자
    "5F"(room) {
      const g = room.group;
      room.doors.push(door(g, 0.5, 0x3a4a5a, "관리사무소"));
      const board = put(g, box(2.2, 1.3, 0.06), lambert(0x8a6a46), -4.4, 1.6, HALL.back + 0.04);
      [[-0.6, 0.25, 0xf6e7a1], [0.1, 0.3, 0xefe6c8], [0.65, 0.1, 0xf3c4c4], [-0.3, -0.3, 0xcfe0ea], [0.45, -0.32, 0xefe6c8]].forEach(([x, y, c]) => put(board, box(0.45, 0.4, 0.02), lambert(c), x, y, 0.04));
      put(g, box(0.5, 1.1, 0.5), lambert(0xd8dde0), 4.6, 0.55, -0.7);           // 정수기
      put(g, cyl(0.2, 0.2, 0.45, 8), basic(0x7ab8e0, { transparent: true, opacity: 0.7 }), 4.6, 1.35, -0.7);
      put(g, box(0.6, 0.08, 0.6), lambert(0x2a2d33), 6.4, 0.5, -0.3);            // 의자
      put(g, box(0.6, 0.6, 0.08), lambert(0x2a2d33), 6.4, 0.85, -0.6);
    },
  };

  // 2층 · 3층 주거 복도: 문 5개 (01~05호)
  function residential(room, floorNo) {
    [-6, -3, 0, 3, 6].forEach((x, i) => room.doors.push(door(room.group, x, 0x6b4a36, String(floorNo * 100 + i + 1))));
  }

  // ---------- 사건 배우 ----------
  // 사건 id → (root, room) => { update(t, dt, a), targets: [...], scare: 다가가면 튀어나오는지, cleanup }
  // 복도를 좌우로 오가며 서성이는 동물 (scale, 시작 오프셋, 속도)
  function wanderer(root, m, scale, phase, speed) {
    m.scale.setScalar(scale); root.add(m);
    return {
      targets: [m],
      update(t) {
        const w = t * speed + phase * 6, x = -1 + Math.sin(w) * 3.2;
        m.position.set(x, Math.abs(Math.sin(t * 8)) * 0.03, 0.7); m.rotation.y = Math.cos(w) > 0 ? Math.PI / 2 : -Math.PI / 2;
        if (m.userData.legs) { const s = Math.sin(t * 6); m.userData.legs[0].rotation.x = s * 0.45; m.userData.legs[1].rotation.x = -s * 0.45; }
        if (m.userData.body) breathe(m, t, 0.03);
      },
    };
  }

  const ease = (k) => 1 - Math.pow(1 - Math.max(0, Math.min(1, k)), 3);
  const ACTORS = {
    // B1 의문의 그림자: 선반 사이에 서서 깜빡인다. 보고 있으면 갑자기 덮쳐 온다
    E01(root) {
      const s = shadowMan(); s.position.set(2.9, 0, -0.2); root.add(s);
      let popAt = null;
      return {
        targets: [s], scare: true,
        update(t, dt, a) {
          if (popAt === null && a.trigger) popAt = t;
          if (popAt !== null && t - popAt < 1.0) {
            const k = t - popAt, out = k < 0.15 ? ease(k / 0.15) : 1 - ease((k - 0.5) / 0.5);
            s.position.set(2.9 - 1.5 * out, 0, -0.2 + 7 * out); s.scale.setScalar(1 + 0.9 * out); s.visible = true;
            return;
          }
          s.position.set(2.9 + Math.sin(t * 0.7) * 0.1, 0, -0.2); s.scale.setScalar(1);
          s.visible = Math.sin(t * 23) > -0.85 || Math.sin(t * 1.7) < 0.6;            // 가끔 깜빡 사라진다
          s.userData.eyesM.forEach((e) => { e.visible = Math.sin(t * 3) > -0.6; });
        },
      };
    },
    // 1F 소파에서 조는 카피바라
    E05(root) {
      const c = capybara("바라"); c.position.set(3.0, 0.55, 0.15); c.rotation.y = -0.25; c.scale.setScalar(1.15); root.add(c);
      return { targets: [c], update(t) { breathe(c, t * 0.5, 0.05); c.userData.head.rotation.z = -0.15 + Math.sin(t * 0.8) * 0.06; } };
    },
    // 1F 로비에서 신문을 읽는 낯선 여우 (출입표에 없는 동물)
    E17(root) {
      const f = fox(); f.position.set(1.2, 0, 0.4); f.rotation.y = -0.2; f.scale.setScalar(1.3); root.add(f);
      return { targets: [f], update(t) { breathe(f, t * 0.5, 0.04); f.userData.head.rotation.z = Math.sin(t * 0.7) * 0.08; f.userData.tail.rotation.z = Math.sin(t * 1.5) * 0.25; } };
    },
    // 5F 관리사무소 앞 복도를 서성이는 치즈 (전화를 받으면 화면에 나타난다)
    E21(root) {
      const c = cat("치즈"); c.scale.setScalar(1.3); root.add(c);
      return {
        targets: [c],
        update(t) {
          const x = -1.5 + Math.sin(t * 0.45) * 1.6, right = Math.cos(t * 0.45) > 0;
          c.position.set(x, 0, 0.6); c.rotation.y = right ? Math.PI / 2 : -Math.PI / 2;
          const s = Math.sin(t * 6);
          c.userData.legs[0].rotation.x = s * 0.5; c.userData.legs[1].rotation.x = -s * 0.5;
          c.userData.tail.rotation.z = Math.sin(t * 1.6) * 0.3; breathe(c, t, 0.03);
        },
      };
    },
    // 1F 로비에 서 있는 고슴도치 (소리 센서 사건)
    E26(root) {
      const h = hedgehog(); h.position.set(1.4, 0, 0.9); h.scale.setScalar(1.5); h.rotation.y = -0.3; root.add(h);
      return { targets: [h], update(t) { breathe(h, t, 0.04); } };
    },
    // 5F 복도를 서성이는 펭귄 (소리 센서 사건)
    E27(root) { return wanderer(root, penguin(), 2.2, 0.4, 0.7); },
    // ---- 사건 E02~E31 중 새로 만든 것들 (동물 모델은 위의 것을 다시 쓴다) ----
    // 2F 복도를 뛰어다니는 카피바라
    E02(root) {
      const c = capybara("바라"); c.scale.setScalar(1.15); root.add(c);
      return { targets: [c], update(t) { const k = Math.sin(t * 1.1); c.position.set(-1 + k * 4.5, Math.abs(Math.sin(t * 9)) * 0.1, 0.6); c.rotation.y = Math.cos(t * 1.1) > 0 ? 0 : Math.PI; breathe(c, t * 3, 0.05); } };
    },
    // B1 택배실을 돌아다니는 햄스터
    E03(root) { return wanderer(root, hamster("밤톨"), 1.7, 1.0, 0.7); },
    // 4F 런닝머신 위에 서 있는 코코
    E06(root) {
      const g = gecko(); g.position.set(-5.4, 0.25, 0.3); g.scale.setScalar(1.2); root.add(g);
      return { targets: [g], update(t) { breathe(g, t, 0.02); g.userData.tail.rotation.z = Math.sin(t * 1.3) * 0.2; } };
    },
    // 2F 복도를 걸어가는 햄스터
    E08(root) { return wanderer(root, hamster("밤톨"), 1.7, 0.6, 0.8); },
    // 1F 정문으로 들어오는 고양이
    E13(root) {
      const c = cat("나비"); c.scale.setScalar(1.3); root.add(c);
      return { targets: [c], update(t) { const k = Math.min(1, (t % 8) / 5); c.position.set(-5.2 + k * 2.2, 0, 0.1 + k * 1.4); c.rotation.y = 0.5; const s = Math.sin(t * 6) * (k < 1 ? 1 : 0); c.userData.legs[0].rotation.x = s * 0.5; c.userData.legs[1].rotation.x = -s * 0.5; c.userData.tail.rotation.z = Math.sin(t * 1.6) * 0.3; breathe(c, t, 0.03); } };
    },
    // 2F 복도를 서성이는 낯선 여우
    E16(root) { return wanderer(root, fox(), 1.3, 0.5, 0.45); },
    // B1 택배실에 서 있는 낯선 코알라
    E22(root) {
      const k = koala(); k.position.set(-2.6, 0, 0.9); k.scale.setScalar(1.3); root.add(k);
      return { targets: [k], update(t) { breathe(k, t, 0.03); k.rotation.y = Math.sin(t * 0.4) * 0.5; } };
    },
    // 2F 복도를 서성이는 햄스터 (기록은 다른 층)
    E23(root) { return wanderer(root, hamster("콩이"), 1.7, 0.2, 0.6); },
    // 4F 사우나 문 앞의 나비
    E24(root) {
      const g = cat("나비"); g.position.set(2.6, 0, 0.8); g.scale.setScalar(1.3); g.rotation.y = -0.4; root.add(g);
      return { targets: [g], update(t) { breathe(g, t, 0.03); g.userData.tail.rotation.z = Math.sin(t * 1.4) * 0.3; } };
    },
    // B1 택배실에 가만히 서 있는 카피바라 물결
    E18(root) {
      const c = capybara("물결"); c.position.set(-3.4, 0, 0.9); c.scale.setScalar(1.15); root.add(c);
      return { targets: [c], update(tm) { breathe(c, tm * 0.5, 0.05); c.userData.head.rotation.z = Math.sin(tm * 0.8) * 0.05; } };
    },
    // 2F 뒤로 걷는 게코도마뱀
    E07(root) {
      const g = gecko(); root.add(g);
      return {
        targets: [g],
        update(t) {
          const span = 5, cycle = (t * 0.3) % 2, k = cycle < 1 ? cycle : 2 - cycle, dirLeft = cycle < 1;
          g.rotation.y = dirLeft ? Math.PI / 2 : -Math.PI / 2;
          g.position.set(-1.5 + span / 2 - k * span, 0, 0.6);
          g.scale.setScalar(1.35);
          const s = Math.sin(t * 5);
          g.userData.legs[0].rotation.x = s * 0.55; g.userData.legs[1].rotation.x = -s * 0.55;
          g.userData.arms[0].rotation.x = -s * 0.4; g.userData.arms[1].rotation.x = s * 0.4;
          g.userData.body.rotation.x = -0.12;
          breathe(g, t, 0.02);
        },
      };
    },
    // 3F 304호 앞을 서성이는 코알라
    E09(root) {
      const k = koala(); root.add(k);
      return {
        targets: [k],
        update(t) {
          const x = 3 + Math.sin(t * 0.5) * 1.4;
          k.position.set(x, 0, 0.5); k.scale.setScalar(1.3);
          k.rotation.y = Math.cos(t * 0.5) > 0 ? Math.PI / 2 : -Math.PI / 2;
          if (Math.abs(Math.cos(t * 0.5)) < 0.15) k.rotation.y = 0;                 // 멈춰서 카메라를 본다
          const s = Math.sin(t * 6);
          k.userData.legs[0].rotation.x = s * 0.5; k.userData.legs[1].rotation.x = -s * 0.5;
          breathe(k, t, 0.03);
        },
      };
    },
    // 3F 상자를 안고 빈집 305호로 들어가는 곰
    E10(root) {
      const b = standBear(); root.add(b);
      const crate = put(b, box(0.8, 0.6, 0.6), cardboardMat(), 0, 1.4, 0.65);
      const d = rooms["3F"].doors[4];
      return {
        targets: [b],
        update(t) {
          const c = t % 10, walk = Math.min(1, c / 5), enter = Math.max(0, Math.min(1, (c - 5.5) / 1.5));
          b.position.set(-2 + (d.x + 2) * walk, 0, 0.9 - 1.9 * enter);
          b.rotation.y = enter > 0 ? Math.PI : Math.PI / 2;
          b.visible = c < 7.2;
          b.scale.setScalar(1.0);
          const s = Math.sin(t * 6) * (walk < 1 || enter > 0 ? 1 : 0);
          b.userData.legs[0].rotation.x = s * 0.5; b.userData.legs[1].rotation.x = -s * 0.5;
          d.hinge.rotation.y = -1.3;                                                 // 문은 열려 있다
          crate.visible = true;
        },
        cleanup() { d.hinge.rotation.y = 0; },
      };
    },
    // 4F 빛나는 고슴도치가 사우나 쪽으로 걸어간다
    E12(root) {
      const h = hedgehog(); h.rotation.y = Math.PI / 2; root.add(h);
      return {
        targets: [h],
        update(t, dt) {
          const x = -7 + ((t * 1.0) % 10.6);
          h.position.set(x, Math.abs(Math.sin(t * 6)) * 0.03, 0.9);
          h.scale.setScalar(1.5);
          const pulse = 0.55 + 0.45 * Math.sin(t * 7) * Math.sin(t * 2.3);
          h.userData.neon.color.setRGB(0.22 + 0.5 * pulse, 1, 0.08 + 0.5 * pulse);
          h.userData.glow.intensity = 0.9 + pulse * 1.6;
          breathe(h, t, 0.04);
        },
      };
    },
    // 5F 관리사무소 문을 두드리는 사슴. 보고 있으면 휙 돌아 카메라로 다가온다
    E14(root) {
      const d = deer(); d.position.set(0.8, 0, 0.5); d.rotation.y = Math.PI; d.scale.setScalar(1.2); root.add(d);
      let popAt = null;
      return {
        targets: [d], scare: true,
        update(t, dt, a) {
          if (popAt === null && a.trigger) popAt = t;
          if (popAt !== null && t - popAt < 1.1) {
            const k = t - popAt, out = k < 0.12 ? ease(k / 0.12) : 1 - ease((k - 0.6) / 0.5);
            d.rotation.y = Math.PI * (1 - Math.min(1, k / 0.12));
            d.position.set(0.8, 0, 0.5 + 6.5 * out); d.scale.setScalar(1.2 + 0.8 * out);
            return;
          }
          d.position.set(0.8, 0, 0.5); d.scale.setScalar(1.2); d.rotation.y = Math.PI;
          const knock = Math.max(0, Math.sin(t * 7)) * (Math.sin(t * 0.9) > 0 ? 1 : 0);
          d.userData.head.rotation.x = knock * 0.35;
          d.userData.legs[0].rotation.x = -knock * 0.6;
        },
      };
    },
  };
  ACTORS.E25 = ACTORS.E01;      // 5층 그림자도 같은 모습
  ACTORS.E20 = ACTORS.E01;      // 전화로 들은 3층 그림자도 화면에 보인다
  ACTORS.T1 = ACTORS.E12;   // 튜토리얼 연습 사건 (tutorial.js)
  ACTORS.E19 = ACTORS.E01;      // 3층 그림자도 B1 그림자와 같은 모습 (shortcut: 3F 시점에서 위치가 어색하면 따로 만들 것)

  // ---------- 준비 / 구역 전환 / 루프 ----------
  function dispose(group) {
    group.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); }
    });
  }

  function init(container) {
    try {
      if (typeof THREE === "undefined") throw new Error("three.js 없음");
      renderer = new THREE.WebGLRenderer({ antialias: false, alpha: false });
      renderer.setPixelRatio(1);
      renderer.setSize(W, H, false);
      host = container;
      scene = new THREE.Scene();
      scene.background = new THREE.Color(0x04070a);
      scene.fog = new THREE.Fog(0x04070a, 20, 40);
      camera = new THREE.PerspectiveCamera(CAM.fov, W / H, 0.1, 80);
      buildShell();
      CAMS.forEach((c) => {
        const group = new THREE.Group(), actorsG = new THREE.Group();
        group.add(actorsG);
        scene.add(group);
        rooms[c.id] = { group, actors: actorsG, doors: [] };
        BUILD[c.id](rooms[c.id]);
        group.visible = false;
      });
      renderer.domElement.className = "cctv-canvas";
      container.appendChild(renderer.domElement);
      ok = true;
      show(current);
      fit();
      if (typeof ResizeObserver === "function") new ResizeObserver(() => fit()).observe(container);
      window.addEventListener("resize", fit);
      running = true; last = performance.now(); requestAnimationFrame(loop);
    } catch (e) {
      console.warn("CCTV 3D 연출을 쓸 수 없어요 (자막으로 진행):", e);
      ok = false;
    }
    return ok;
  }

  // 구역마다 바닥 색을 조금 다르게
  const FLOOR_TINT = { B1: 0x7c766a, "1F": 0x948468, "2F": 0x8c7c62, "3F": 0x887a68, "4F": 0x7c786a, "5F": 0x8c7a68 };

  function show(cam) {
    current = cam;
    if (!ok) return;
    Object.entries(rooms).forEach(([id, r]) => { r.group.visible = id === cam; });
    floorMat.color.set(FLOOR_TINT[cam] || 0x8c7c62);
    Object.values(actors).forEach((a) => { if (a.cam === cam) a.dwell = 0; });
    render(0);
  }

  function addActor(id, cam) {
    if (!ok || !ACTORS[id] || actors[id]) return;
    const group = new THREE.Group();
    rooms[cam].actors.add(group);
    const spec = ACTORS[id](group, rooms[cam]);
    actors[id] = Object.assign({ cam, group, dwell: 0, trigger: false, scared: false, t0: time }, spec);
  }

  function removeActor(id) {
    const a = actors[id];
    if (!a) return;
    if (a.cleanup) a.cleanup();
    a.group.parent.remove(a.group);
    dispose(a.group);
    delete actors[id];
  }

  function render(dt) {
    camera.position.set(0, CAM.y, camZ);
    camera.lookAt(0, CAM.lookY, CAM.lookZ);
    Object.entries(actors).forEach(([id, a]) => {
      if (a.cam !== current) return;
      if (a.scare && !a.scared) {                                   // 화면을 보고 있으면 잠시 뒤 튀어나온다
        a.dwell += dt || 0;
        if (a.dwell > 1.6) a.trigger = true;
        if (a.trigger) { a.scared = true; if (onScare) onScare(); }
      }
      a.update(time - a.t0, dt || 0, a);
    });
    renderer.render(scene, camera);
  }

  function loop(now) {
    if (!running) return;
    requestAnimationFrame(loop);
    acc += Math.min(0.25, (now - last) / 1000);
    last = now;
    if (acc < 1 / FPS) return;
    const dt = acc; acc = 0; time += dt;
    render(dt);
  }

  // 화면 크기가 바뀌면 렌더 크기 · 카메라 비율 · 거리를 맞춘다 (구역 전체가 화면에 들어오도록)
  function fit() {
    if (!ok || !host) return;
    const w = host.clientWidth, h = host.clientHeight;
    if (!w || !h) return;
    const aspect = w / h, RH = 180, RW = Math.max(160, Math.min(560, Math.round(RH * aspect)));
    renderer.setSize(RW, RH, false);
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    const tan = Math.tan((CAM.fov / 2) * Math.PI / 180);
    camZ = CAM.lookZ + Math.max(8, Math.min(22, 7.3 / (tan * aspect)));   // 가운데(z≈0)에서 좌우 ±7.3 이 보이도록
    render(0);
  }

  // 화면 좌표(-1~1)를 눌렀을 때 맞힌 사건 id. 보이지 않는 것은 못 누른다
  let ray = null, onScare = null;
  function pick(x, y) {
    if (!ok) return null;
    const list = Object.entries(actors).filter(([, a]) => a.cam === current);
    if (!list.length) return null;
    const shown = (o) => { for (; o; o = o.parent) if (!o.visible) return false; return true; };
    ray = ray || new THREE.Raycaster();
    ray.setFromCamera({ x, y }, camera);
    for (const [id, a] of list) if (ray.intersectObjects(a.targets, true).some((h) => shown(h.object))) return id;
    const v = new THREE.Vector3(), b = new THREE.Box3();               // 작은 것도 누르기 쉽게: 중심 근처면 OK
    for (const [id, a] of list) {
      const hit = a.targets.some((o) => {
        if (!shown(o)) return false;
        b.setFromObject(o); b.getCenter(v); v.project(camera);
        return Math.abs(v.x - x) < 0.08 && Math.abs(v.y - y) < 0.12 && v.z < 1;
      });
      if (hit) return id;
    }
    return null;
  }

  return {
    init, show, fit, pick, addActor, removeActor,
    found(id) { const a = actors[id]; if (a && a.scare && !a.scared) a.trigger = true; },   // 누르면 아직 안 튀어나온 것은 바로 튀어나온다
    has: (id) => !!actors[id],
    set onScare(fn) { onScare = fn; },
    get ok() { return ok; },
    get cam() { return current; },
  };
})();
