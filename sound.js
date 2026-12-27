// ============================================================
// sound.js — 효과음 · 배경 음악 (CCTV 잡음 · 점프 스케어 · 알람 · 전화벨 포함)
// 소리 파일 없이 Web Audio 로 직접 만든다 (레트로 게임기 같은 단순한 파형).
//  - 브라우저 정책상 첫 클릭 이후에만 소리가 난다 → Sfx.unlock() 을 첫 클릭에서 부른다.
//  - 소리를 못 쓰는 환경이면 모든 함수가 조용히 아무 일도 하지 않는다.
// ============================================================

const Sfx = (() => {
  let ctx = null, master = null, muted = false, ambience = null, bgmData = null;

  function ready() {
    try {
      if (!ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return false;
        ctx = new AC();
        master = ctx.createGain();
        master.gain.value = muted ? 0 : 0.5;
        master.connect(ctx.destination);
      }
      if (ctx.state === "suspended") ctx.resume();
      return true;
    } catch (e) {
      ctx = null;
      return false;
    }
  }

  // 음 하나: 주파수, 길이(초), 파형, 크기, 시작 지연(초), 끝 주파수(미끄러짐)
  function tone(freq, dur, type, vol, delay, slideTo) {
    if (!ready()) return;
    try {
      const t0 = ctx.currentTime + (delay || 0);
      const osc = ctx.createOscillator(), gain = ctx.createGain();
      osc.type = type || "square";
      osc.frequency.setValueAtTime(freq, t0);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(vol || 0.2, t0 + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(gain); gain.connect(master);
      osc.start(t0); osc.stop(t0 + dur + 0.02);
    } catch (e) { /* 소리 실패는 게임에 영향 없음 */ }
  }

  // ---------- 배경 음악: 느린 8비트 야간근무 곡 + 옅은 지지직 ----------
  // 한 바퀴(38.4초)를 처음 한 번만 미리 만들어 끊김 없이 되풀이한다
  const BGM = {
    VOL: 0.8,          // 음악 전체 크기
    STATIC: 0.5,       // 지지직 크기 (0 = 없음, 숫자가 클수록 크다)
    BEAT: 0.6, BEATS: 64, RATE: 32000,
    CHORDS: [[45, 57, 60, 64, 67], [41, 53, 57, 60, 64], [43, 55, 59, 62, 65], [40, 52, 56, 59, 62]],   // [베이스, 화음 4개] (미디 음 번호)
    ARP: [1, 3, 2, 4, 3, 2, 4, 3],
    MELODY: [[76, 16], [74, 17.5], [72, 18], [69, 20], [72, 22], [71, 24], [74, 25.5], [71, 26], [68, 28], [76, 32], [79, 33.5], [76, 34],
      [72, 36], [77, 38], [74, 40], [71, 42], [68, 44], [71, 46], [69, 48], [64, 50], [65, 52], [71, 56], [68, 60]],       // [음, 박]
  };
  const rand = () => Math.random() * 2 - 1;

  // 지지직 한 바퀴: 바탕 잡음 + 톡톡 튀는 소리 + 크게 지지직 3번
  function bgmStatic(n) {
    const d = new Float32Array(n), R = BGM.RATE;
    for (let i = 0; i < n; i++) d[i] = rand() * 0.03 * (1 + 0.5 * Math.sin((i / n) * Math.PI * 10));
    const burst = (at, len, vol, cut, shape) => {                 // cut 표본마다 소리가 끊겼다 이어졌다 한다
      let on = 1;
      for (let j = 0; j < len; j++) { if (j % cut === 0) on = Math.random() < 0.65 ? 1 : 0.12; d[(at + j) % n] += rand() * vol * on * shape(j / len); }
    };
    const fade = (x) => 1 - x, swell = (x) => Math.sin(x * Math.PI);
    for (let k = 0; k < (n / R) * 5; k++) burst(Math.floor(Math.random() * n), 20 + Math.floor(Math.random() * 90), 0.1 + Math.random() * 0.35, 200, fade);
    for (let k = 0; k < 3; k++) burst(Math.floor(((k + Math.random() * 0.8) / 3) * n), Math.floor((0.25 + Math.random() * 0.7) * R), 0.2, 260, swell);
    return d;
  }

  function renderBgm() {
    const sec = BGM.BEAT * BGM.BEATS, n = Math.round(sec * BGM.RATE);
    const OC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    const oc = new OC(1, n * 2, BGM.RATE);                        // 두 바퀴를 만들고 둘째 바퀴만 쓴다 (앞 바퀴의 울림이 이어지게)
    const out = oc.createGain(); out.connect(oc.destination);
    const echo = oc.createDelay(1), back = oc.createGain(), wet = oc.createGain();
    echo.delayTime.value = BGM.BEAT * 0.75; back.gain.value = 0.38; wet.gain.value = 0.4;
    echo.connect(back); back.connect(echo); echo.connect(wet); wet.connect(out);
    const wobble = oc.createOscillator(), depth = oc.createGain(); // 낡은 테이프처럼 음이 살짝 흔들린다
    wobble.frequency.value = Math.round(sec / 2) / sec; depth.gain.value = 3; wobble.connect(depth); wobble.start();
    [0, sec].forEach((t0) => {
      const note = (midi, beat, dur, type, vol, cut, withEcho) => {
        const t = t0 + beat * BGM.BEAT, len = dur * BGM.BEAT, o = oc.createOscillator(), g = oc.createGain(), lp = oc.createBiquadFilter();
        o.type = type; o.frequency.value = 440 * Math.pow(2, (midi - 69) / 12); depth.connect(o.detune);
        lp.type = "lowpass"; lp.frequency.value = cut;
        g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.008); g.gain.setTargetAtTime(0.0001, t + 0.008, len / 3.2);
        o.connect(lp); lp.connect(g); g.connect(out); if (withEcho) g.connect(echo);
        o.start(t); o.stop(t + len * 1.6);
      };
      for (let b = 0; b < BGM.BEATS; b++) {
        const c = BGM.CHORDS[Math.floor(b / 4) % 4];
        if (b % 4 === 0) note(c[0], b, 1.6, "triangle", 0.26, 8000);
        if (b % 4 === 2) note(c[0], b + 0.5, 0.7, "triangle", 0.2, 8000);
        [0, 1].forEach((h) => note(c[BGM.ARP[(b * 2 + h) % 8]] + 12, b + h / 2, 0.32, "square", 0.028, 1800));
      }
      BGM.MELODY.forEach(([m, b]) => note(m, b, 1.5, "square", 0.05, 2200, true));
    });
    const buf = oc.createBuffer(1, n, BGM.RATE), src = oc.createBufferSource(), band = oc.createBiquadFilter(), vol = oc.createGain();
    buf.getChannelData(0).set(bgmStatic(n));
    src.buffer = buf; src.loop = true; band.type = "bandpass"; band.frequency.value = 2600; band.Q.value = 0.5; vol.gain.value = BGM.STATIC;
    src.connect(band); band.connect(vol); vol.connect(out); src.start();
    return new Promise((ok, fail) => {                            // 옛 사파리는 Promise 대신 oncomplete 만 쓴다
      oc.oncomplete = (e) => ok(e.renderedBuffer.getChannelData(0).slice(n));
      const p = oc.startRendering(); if (p && p.catch) p.catch(fail);
    });
  }

  function startAmbience() {
    if (ambience || !ready()) return;
    const me = ambience = { src: null };
    try {
      bgmData = bgmData || renderBgm();
      bgmData.then((d) => {
        if (ambience !== me) return;                              // 만드는 사이에 껐다
        const buf = ctx.createBuffer(1, d.length, BGM.RATE), g = ctx.createGain();
        buf.getChannelData(0).set(d);
        me.src = ctx.createBufferSource(); me.src.buffer = buf; me.src.loop = true;
        g.gain.setValueAtTime(0.0001, ctx.currentTime); g.gain.linearRampToValueAtTime(BGM.VOL, ctx.currentTime + 2);
        me.src.connect(g); g.connect(master); me.src.start();
      }).catch(() => { /* 음악 없이도 게임은 된다 */ });
    } catch (e) { /* 음악 없이도 게임은 된다 */ }
  }

  // 잡음 한 덩어리: 길이(초), 크기, 필터 중심 주파수
  function noise(dur, vol, freq) {
    if (!ready()) return;
    try {
      const t0 = ctx.currentTime, len = Math.max(1, Math.floor(ctx.sampleRate * dur));
      const buffer = ctx.createBuffer(1, len, ctx.sampleRate), d = buffer.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (Math.random() < 0.15 ? 1 : 0.5);   // 툭툭 끊기는 잡음
      const src = ctx.createBufferSource(); src.buffer = buffer;
      const band = ctx.createBiquadFilter(); band.type = "bandpass"; band.frequency.value = freq || 3000; band.Q.value = 0.4;
      const g = ctx.createGain();
      g.gain.setValueAtTime(vol, t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      src.connect(band); band.connect(g); g.connect(master);
      src.start(t0); src.stop(t0 + dur + 0.02);
    } catch (e) { /* 무시 */ }
  }

  function stopAmbience() {
    if (!ambience) return;
    try { if (ambience.src) ambience.src.stop(); } catch (e) { /* 무시 */ }
    ambience = null;
  }

  return {
    unlock() { if (ready()) startAmbience(); },
    startAmbience,
    stopAmbience,
    click() { tone(880, 0.05, "square", 0.08); },
    // CCTV 지지직
    static(strength) { const k = strength || 1; noise(0.18 + 0.35 * k, 0.12 + 0.18 * k, 2200 + Math.random() * 2500); },
    // 점프 스케어: 불협화음 찌르기 + 큰 잡음 + 낮은 쿵
    scare() {
      [466, 494, 523, 554].forEach((f, i) => tone(f, 0.9, "sawtooth", 0.16, i * 0.01, f * 0.94));
      tone(1244, 0.5, "square", 0.08, 0, 1100);
      tone(70, 0.8, "sine", 0.6, 0, 40);
      noise(0.7, 0.45, 1800);
    },
    // 이상현상을 찾았을 때: 낮은 심장 소리 두 번
    found() { tone(62, 0.18, "sine", 0.6, 0, 48); tone(58, 0.22, "sine", 0.5, 0.24, 44); tone(988, 0.12, "square", 0.06, 0.1); },
    open() { tone(330, 0.08, "square", 0.1); tone(660, 0.1, "square", 0.1, 0.07); },
    // CCTV 이상 감지 알람: 짧은 삐-뽀 세 번
    alarm() { [0, 0.28, 0.56].forEach((d) => { tone(1320, 0.12, "square", 0.13, d); tone(990, 0.12, "square", 0.13, d + 0.13); }); },
    // 전화벨: 따르릉 한 번 (울리는 동안 game.js 가 되풀이해 부른다)
    ring() { for (let i = 0; i < 10; i++) tone(i % 2 ? 640 : 800, 0.05, "square", 0.08, i * 0.05); },
    // 커피 미니게임: 숨 맞춤 / 빗나감 / 커피 한 모금
    hit() { tone(660, 0.09, "triangle", 0.18); tone(990, 0.12, "triangle", 0.14, 0.06); },
    miss() { tone(180, 0.15, "square", 0.1, 0, 140); },
    sip() { noise(0.35, 0.12, 700); tone(420, 0.25, "sine", 0.12, 0.1, 300); },
    correct() { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.14, "square", 0.14, i * 0.09)); },
    wrong() { tone(196, 0.3, "sawtooth", 0.2, 0, 98); tone(92, 0.35, "square", 0.12, 0.12, 55); },
    win() { [523, 659, 784, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.2, "square", 0.14, i * 0.13)); },
    lose() { [392, 330, 262, 196, 131].forEach((f, i) => tone(f, 0.32, "sawtooth", 0.16, i * 0.2)); },
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.5;
      return muted;
    },
    get muted() { return muted; },
  };
})();
