/* Reeisawake motion: a morphing point field and a laptop you can turn. */
(function () {
  "use strict";
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const stage = document.getElementById("awakeStage");
  const hero = document.querySelector(".hero");
  if (!stage || !hero) return;

  const art = hero.querySelector(".art");
  const glCanvas = document.getElementById("awakeGL");
  const fieldCanvas = document.getElementById("awakeField");
  if (fieldCanvas) hero.prepend(fieldCanvas);
  stage.hidden = false;
  const scene = !calm && glCanvas ? makeScene(glCanvas, decide) : null;
  const howCanvas = document.getElementById("howGL");
  const howPlayEl = document.getElementById("howPlay");
  const howScene = !calm && howCanvas ? makeScene(howCanvas, null, { compact: true }) : null;
  if (howScene && howPlayEl) {
    howPlayEl.classList.add("has-gl");
    howScene.wake();
  }
  if (scene && art) art.classList.add("is-replaced");
  if (!scene) stage.hidden = true;
  else stage.hidden = false;

  const status = document.getElementById("awakeStatus");
  const lidBtn = document.getElementById("awakeLid");
  const modeBtn = document.getElementById("awakeMode");
  const allowBtn = document.getElementById("awakeAllow");
  const denyBtn = document.getElementById("awakeDeny");
  let keptAwake = true;
  let lid = "closed";
  let answer = "";
  let touched = false;
  const field = fieldCanvas && !calm ? makeField(fieldCanvas) : null;
  if (fieldCanvas) fieldCanvas.dataset.webgl = field ? "on" : "off";

  function setStatus(text) {
    if (status) status.textContent = text;
  }

  function render() {
    stage.dataset.lid = lid;
    if (lid === "open") {
      stage.dataset.state = "open";
      answer = "";
      setStatus("Lid open. The Mac is awake, the usual way.");
      if (lidBtn) lidBtn.textContent = "Close the lid";
    } else if (!keptAwake) {
      stage.dataset.state = "asleep";
      answer = "";
      setStatus("Lid closed. The Mac fell asleep, and the phone lost it.");
      if (lidBtn) lidBtn.textContent = "Open the lid";
    } else if (answer) {
      stage.dataset.state = answer;
      setStatus(answer === "allowed" ? "Allowed. Claude can keep using the Mac." : "Denied. The command never ran.");
      if (lidBtn) lidBtn.textContent = "Open the lid";
    } else {
      stage.dataset.state = "asking";
      setStatus("Lid closed. Reeisawake is keeping the Mac awake.");
      if (lidBtn) lidBtn.textContent = "Open the lid";
    }
    scene.setPlay({ lid: lid, awake: keptAwake || lid === "open", asleep: lid === "closed" && !keptAwake, answer: answer });
    if (field) field.form(lid === "closed" && !keptAwake ? 1 : 0);
  }

  lidBtn && lidBtn.addEventListener("click", () => {
    touched = true;
    lid = lid === "closed" ? "open" : "closed";
    answer = "";
    render();
  });
  modeBtn && modeBtn.addEventListener("click", () => {
    touched = true;
    keptAwake = !keptAwake;
    modeBtn.setAttribute("aria-pressed", keptAwake ? "true" : "false");
    modeBtn.textContent = keptAwake ? "Reeisawake on" : "Reeisawake off";
    answer = "";
    render();
  });
  function decide(ok) {
    if (lid !== "closed" || !keptAwake) return;
    touched = true;
    answer = ok ? "allowed" : "denied";
    render();
  }
  allowBtn && allowBtn.addEventListener("click", () => decide(true));
  denyBtn && denyBtn.addEventListener("click", () => decide(false));
  if (glCanvas) glCanvas.addEventListener("pointerdown", () => { touched = true; });
  if (scene) render();
  hero.addEventListener("pointermove", (e) => {
    const r = hero.getBoundingClientRect();
    if (scene) scene.look((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height);
    if (field) field.point(e.clientX - r.left, e.clientY - r.top);
  });
  hero.addEventListener("pointerleave", () => {
    if (scene) scene.look(0.72, 0.42);
    if (field) field.leave();
  });
  addEventListener("scroll", () => {
    if (!field) return;
    const heroBox = hero.getBoundingClientRect();
    const k = Math.min(1, Math.max(0, (innerHeight * 0.15 - heroBox.bottom) / (innerHeight * 0.45)));
    field.noise(k);
  }, { passive: true });

  splitHeadline();
  splitHeads();
  magnetic();
  cardTilt();
  if (howScene && howPlayEl) {
    howPlayEl.addEventListener("pointermove", (e) => {
      const box = howPlayEl.getBoundingClientRect();
      howScene.look((e.clientX - box.left) / box.width, (e.clientY - box.top) / box.height);
    });
    howPlayEl.addEventListener("pointerleave", () => howScene.look(0.62, 0.42));
  }
  playHow();
  progress();
  howTilt();
  followCursor();
  playChat();
  revealFilm();

  function splitHeadline() {
    const title = hero.querySelector("h1");
    if (!title || title.dataset.split || calm) return;
    title.dataset.split = "1";
    title.classList.add("is-live");
    const words = title.textContent.trim().split(/\s+/);
    title.textContent = "";
    words.forEach((word, wi) => {
      const wrap = document.createElement("span");
      wrap.className = "word";
      [...word].forEach((ch) => {
        const span = document.createElement("span");
        span.className = "ch";
        span.textContent = ch;
        wrap.appendChild(span);
      });
      title.appendChild(wrap);
      if (wi < words.length - 1) title.appendChild(document.createTextNode(" "));
    });
    const letters = [...title.querySelectorAll(".ch")];
    const liftNow = letters.map(() => 0);
    let mx = -1e4, my = -1e4, raf = 0, boxes = [];
    const measure = () => {
      boxes = letters.map((letter) => {
        const box = letter.getBoundingClientRect();
        return [box.left + box.width / 2, box.top + box.height / 2];
      });
    };
    const tick = () => {
      let busy = false;
      letters.forEach((letter, i) => {
        const d = Math.hypot(boxes[i][0] - mx, (boxes[i][1] - my) * 1.15);
        const goal = Math.max(0, 1 - d / 210) * 11;
        const gap = goal - liftNow[i];
        liftNow[i] += gap * 0.22;
        if (Math.abs(gap) > 0.15) busy = true;
        letter.style.transform = "translateY(" + (-liftNow[i]).toFixed(2) + "px)";
      });
      raf = busy ? requestAnimationFrame(tick) : 0;
    };
    const wake = () => { if (!raf) raf = requestAnimationFrame(tick); };
    document.fonts.ready.then(() => { measure(); wake(); });
    addEventListener("resize", () => { measure(); });
    hero.addEventListener("pointermove", (e) => {
      if (e.pointerType !== "mouse") return;
      if (mx < -1e3) measure();
      mx = e.clientX;
      my = e.clientY;
      wake();
    });
    hero.addEventListener("pointerleave", () => { mx = my = -1e4; wake(); });
  }

  function splitHeads() {
    if (calm) return;
    const heads = [...document.querySelectorAll(".band h2")];
    const io = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) entry.target.classList.add("is-in");
      });
    }, { threshold: 0.35 });
    heads.forEach((head) => {
      if (head.dataset.split) return;
      head.dataset.split = "1";
      const words = head.textContent.trim().split(/\s+/);
      head.textContent = "";
      head.classList.add("is-split");
      words.forEach((word, i) => {
        const span = document.createElement("span");
        span.className = "awake-word";
        span.style.transitionDelay = (i * 45) + "ms";
        span.textContent = word;
        head.appendChild(span);
        if (i < words.length - 1) head.appendChild(document.createTextNode(" "));
      });
      io.observe(head);
    });
  }

  function followCursor() {
    const dot = document.getElementById("awakeCursor");
    if (!dot || calm || !matchMedia("(hover:hover) and (pointer:fine)").matches) return;
    let x = -40, y = -40, tx = -40, ty = -40, raf = 0;
    const tick = () => {
      x += (tx - x) * 0.22;
      y += (ty - y) * 0.22;
      dot.style.transform = "translate(" + x.toFixed(1) + "px," + y.toFixed(1) + "px)";
      raf = Math.hypot(tx - x, ty - y) > 0.2 ? requestAnimationFrame(tick) : 0;
    };
    addEventListener("pointermove", (e) => {
      if (e.pointerType !== "mouse") return;
      tx = e.clientX;
      ty = e.clientY;
      dot.classList.add("is-on");
      const hot = e.target && e.target.closest && e.target.closest("#awakeGL,button,.btn,.step,a");
      dot.classList.toggle("is-hot", !!hot);
      if (!raf) raf = requestAnimationFrame(tick);
    }, { passive: true });
    document.addEventListener("pointerleave", () => dot.classList.remove("is-on"));
  }

  function revealFilm() {
    const bits = [...document.querySelectorAll(".filmstage, .shotgrid figure")];
    if (!bits.length) return;
    if (calm) {
      bits.forEach((bit) => bit.classList.add("is-in"));
      return;
    }
    bits.forEach((bit, i) => { bit.style.transitionDelay = (i * 90) + "ms"; });
    const io = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add("is-in");
        io.unobserve(entry.target);
      });
    }, { threshold: 0.2 });
    bits.forEach((bit) => io.observe(bit));
    setTimeout(() => bits.forEach((bit) => bit.classList.add("is-in")), 2200);
  }

  function playChat() {
    const chat = document.querySelector("#phone .chat");
    if (!chat) return;
    const msgs = [...chat.querySelectorAll(".msg")];
    if (calm || !msgs.length) return;
    msgs.forEach((msg) => msg.classList.add("is-wait"));
    const io = new IntersectionObserver((entries) => {
      if (!entries[0].isIntersecting) return;
      io.disconnect();
      msgs.forEach((msg, i) => setTimeout(() => msg.classList.add("is-in"), 180 + i * 260));
    }, { threshold: 0.35 });
    io.observe(chat);
  }

  function playHow() {
    const play = document.getElementById("howPlay");
    const steps = [...document.querySelectorAll("#how .step")];
    if (!play || !steps.length) return;
    const title = document.getElementById("howPlayTitle");
    const note = document.getElementById("howPlayNote");
    const copy = document.getElementById("howPlayCopy");
    const lines = [
      ["Claude is open", "Leave the app running before you go.", "Step 1. Leave Claude open."],
      ["Staying awake", "The lid is closed. Your phone just buzzed.", "Step 2. Close the lid. The Mac stays awake."],
      ["Claude on your phone", "It can still use the Mac.", "Step 3. Keep using Claude from your phone."],
      ["Mac is sleeping", "You said when. The Mac can rest.", "Step 4. Sleep when you say."]
    ];
    function show(i) {
      play.dataset.step = String(i + 1);
      steps.forEach((step, n) => step.classList.toggle("is-on", n === i));
      if (title) title.textContent = lines[i][0];
      if (note) note.textContent = lines[i][1];
      if (copy) copy.textContent = lines[i][2];
      if (howScene) {
        const lid = i === 0 ? "open" : "closed";
        howScene.setPlay({ lid: lid, awake: i !== 3, asleep: i === 3, answer: i === 2 ? "allowed" : "" });
      }
    }
    let at = 0;
    let timer = 0;
    const arm = () => {
      if (calm) return;
      clearInterval(timer);
      timer = setInterval(() => {
        if (play.matches(":hover") || document.activeElement && play.parentElement.contains(document.activeElement)) return;
        const box = play.getBoundingClientRect();
        if (box.bottom < 80 || box.top > innerHeight - 80) return;
        at = (at + 1) % lines.length;
        show(at);
      }, 4200);
    };
    steps.forEach((step, i) => {
      const pick = () => { at = i; show(i); arm(); };
      step.addEventListener("click", pick);
      step.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(); }
      });
    });
    show(0);
    arm();
  }

  function progress() {
    const bar = document.getElementById("awakeProgress");
    if (!bar || calm) return;
    const run = () => {
      const max = document.documentElement.scrollHeight - innerHeight;
      bar.style.transform = "scaleX(" + (max > 0 ? scrollY / max : 0) + ")";
    };
    addEventListener("scroll", run, { passive: true });
    addEventListener("resize", run);
    run();
  }

  function howTilt() {
    const laptop = document.querySelector(".howplay-laptop");
    const play = document.getElementById("howPlay");
    if (!laptop || !play || calm || !matchMedia("(hover:hover)").matches) return;
    play.addEventListener("pointermove", (e) => {
      const box = play.getBoundingClientRect();
      const x = (e.clientX - box.left) / box.width - 0.5;
      const y = (e.clientY - box.top) / box.height - 0.5;
      laptop.style.transform = "rotateY(" + (x * 16).toFixed(2) + "deg) rotateX(" + (-y * 10).toFixed(2) + "deg)";
      play.querySelectorAll(".howplay-eyes i").forEach((eye) => {
        eye.style.setProperty("--lx", (x * 10).toFixed(1) + "px");
      });
    });
    play.addEventListener("pointerleave", () => { laptop.style.transform = ""; });
  }

  function cardTilt() {
    if (calm || !matchMedia("(hover:hover) and (pointer:fine)").matches) return;
    document.querySelectorAll(".step, .feat, .ev").forEach((card) => {
      card.addEventListener("pointermove", (e) => {
        const box = card.getBoundingClientRect();
        const x = (e.clientX - box.left) / box.width - 0.5;
        const y = (e.clientY - box.top) / box.height - 0.5;
        card.style.setProperty("--rx", (-y * 8).toFixed(2) + "deg");
        card.style.setProperty("--ry", (x * 10).toFixed(2) + "deg");
        card.classList.add("is-tilt");
      });
      card.addEventListener("pointerleave", () => {
        card.classList.remove("is-tilt");
        card.style.removeProperty("--rx");
        card.style.removeProperty("--ry");
      });
    });
  }

  function magnetic() {
    if (calm || !matchMedia("(hover:hover)").matches) return;
    hero.querySelectorAll(".btn").forEach((btn) => {
      btn.addEventListener("pointermove", (e) => {
        const box = btn.getBoundingClientRect();
        const x = e.clientX - (box.left + box.width / 2);
        const y = e.clientY - (box.top + box.height / 2);
        btn.style.transform = "translate(" + (x * 0.18).toFixed(1) + "px," + (y * 0.22).toFixed(1) + "px)";
      });
      btn.addEventListener("pointerleave", () => { btn.style.transform = ""; });
    });
  }

  function makeField(canvas) {
    const gl = canvas.getContext("webgl", { alpha: true, antialias: false, premultipliedAlpha: true });
    if (!gl) return null;
    const vert = `
      attribute vec3 aNoise; attribute vec3 aEyes; attribute vec3 aShut; attribute vec4 aSeed; attribute float aHold;
      uniform float uTime, uMix, uNoise, uForm, uAspect, uPush, uTurn, uScale, uSize, uNarrow;
      uniform vec2 uShift, uPoint; uniform vec4 uBox;
      varying vec3 vCol; varying float vA;
      void main(){
        float m = smoothstep(0.0, 1.0, uMix * 1.45 - aSeed.x * 0.45);
        vec3 shape = mix(aEyes, aShut, uForm);
        vec3 p = mix(aNoise, shape, m);
        float arc = sin(m * 3.14159);
        p += (aSeed.xyz - 0.5) * arc * 0.55;
        p += vec3(sin(uTime*.7+aSeed.x*28.), cos(uTime*.55+aSeed.y*24.), sin(uTime*.4+aSeed.z*20.)) * mix(.02, .004, m);
        float n = smoothstep(0.0, 1.0, uNoise);
        p = mix(p, aNoise, n);
        float t = uTurn;
        float x = p.x * cos(t) - p.z * sin(t);
        float z = p.x * sin(t) + p.z * cos(t);
        float w = 3.0 / (3.0 - z);
        vec2 s = vec2(x, p.y) * uScale * w;
        s.x = s.x / max(uAspect, 0.45) + uShift.x;
        s.y = s.y + uShift.y;
        if (aHold > 0.5) {
          s = aNoise.xy;
          s.x += sin(uTime * 0.35 + aSeed.x * 14.0) * 0.018;
          s.y += cos(uTime * 0.28 + aSeed.y * 12.0) * 0.016;
        }
        vec2 d = s - uPoint;
        float r = length(d);
        float formedEye = step(0.62, m) * (1.0 - step(0.5, aHold));
        float pushAmt = mix(aHold > 0.5 ? 0.05 : 0.016, 0.0, formedEye);
        s += normalize(d + 0.0001) * uPush * exp(-r * r * 26.0) * pushAmt;
        gl_Position = vec4(s, 0.0, 1.0);
        gl_PointSize = uSize * w * (0.7 + 0.7 * aSeed.w) * (aHold > 0.5 ? 1.05 : 1.12) * (1.0 + (1.0 - m) * 0.35);
        vec3 plum = vec3(.20,.14,.26), rose = vec3(.72,.29,.48), blush = vec3(.91,.56,.70);
        vec3 c = mix(plum, rose, aSeed.x);
        c = mix(c, blush, step(.84, aSeed.y) * .7);
        vCol = c;
        float overText = (1.0 - smoothstep(-0.55, -0.02, s.x)) * (1.0 - uNarrow);
        float spill = (1.0 - smoothstep(uBox.x - 0.22, uBox.x + 0.01, s.x)) * (1.0 - uNarrow);
        float copy = (1.0 - uNarrow) * (1.0 - smoothstep(uBox.x - 0.16, uBox.x + 0.04, s.x));
        float keep = mix(1.0, aHold > 0.5 ? 0.08 : 0.02, max(max(overText, spill), copy));
        float formed = aHold > 0.5 ? 0.78 : mix(.86, 1.0, m);
        float sweep = fract(uTime * 0.11) * 2.6 - 1.3;
        float lit = (1.0 - n) * exp(-pow((p.x - sweep) * 2.4, 2.0));
        float glow = uPush * exp(-r * r * 16.0) * (1.0 - formedEye) * (aHold > 0.5 ? 1.0 : 0.35);
        float above = uNarrow * smoothstep(uBox.w - 0.16, uBox.w + 0.02, s.y);
        float below = uNarrow * (1.0 - smoothstep(uBox.z - 0.04, uBox.z + 0.1, s.y));
        vA = formed * (.58 + .42 * aSeed.w) * keep * (1.0 + lit * 0.55 + glow * 0.45) * (1.0 - above) * (1.0 - below * 0.82);
        gl_PointSize *= 1.0 + lit * 0.85 + glow * 0.35;
      }`;
    const frag = `
      precision mediump float; varying vec3 vCol; varying float vA;
      void main(){
        float r = length(gl_PointCoord - 0.5) * 2.0;
        float core = smoothstep(1.0, 0.12, r);
        float halo = smoothstep(1.0, 0.0, r) * 0.16;
        float a = (core + halo) * vA;
        gl_FragColor = vec4(vCol * a, a);
      }`;
    function shader(type, src) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      return s;
    }
    const prog = gl.createProgram();
    gl.attachShader(prog, shader(gl.VERTEX_SHADER, vert));
    gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, frag));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
    gl.useProgram(prog);
    const rand = rng(26);
    const N = innerWidth < 760 ? 20000 : 46000;
    const eyes = shapePoints(false, N, rand);
    const shut = shapePoints(true, N, rand);
    const noise = new Float32Array(N * 3);
    const target = new Float32Array(N * 3);
    const closed = new Float32Array(N * 3);
    const seed = new Float32Array(N * 4);
    const hold = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const th = rand() * Math.PI * 2;
      const rad = 0.35 + rand() * 1.7;
      noise[i * 3] = Math.cos(th) * rad;
      noise[i * 3 + 1] = (rand() * 2 - 1) * 1.2;
      noise[i * 3 + 2] = Math.sin(th) * rad * 0.7;
      target[i * 3] = eyes[i * 3];
      target[i * 3 + 1] = eyes[i * 3 + 1];
      target[i * 3 + 2] = eyes[i * 3 + 2];
      closed[i * 3] = shut[i * 3];
      closed[i * 3 + 1] = shut[i * 3 + 1];
      closed[i * 3 + 2] = shut[i * 3 + 2];
      seed[i * 4] = rand();
      seed[i * 4 + 1] = rand();
      seed[i * 4 + 2] = rand();
      seed[i * 4 + 3] = rand();
      hold[i] = rand() > 0.8 ? 1 : 0;
      if (hold[i]) {
        noise[i * 3] = rand() * 2.3 - 1.15;
        noise[i * 3 + 1] = rand() * 2.1 - 1.05;
        noise[i * 3 + 2] = 0;
      }
    }
    bind("aNoise", noise, 3);
    bind("aEyes", target, 3);
    bind("aShut", closed, 3);
    bind("aSeed", seed, 4);
    bind("aHold", hold, 1);
    function bind(name, data, size) {
      const loc = gl.getAttribLocation(prog, name);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
    }
    const U = {};
    ["uTime", "uMix", "uNoise", "uForm", "uAspect", "uPush", "uTurn", "uScale", "uSize", "uNarrow", "uShift", "uPoint", "uBox"].forEach((n) => { U[n] = gl.getUniformLocation(prog, n); });
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.clearColor(0, 0, 0, 0);
    let W = 1, H = 1, dpr = 1, mix = 0, noiseTo = 0, noiseNow = 1, push = 0, pushTo = 0, turn = 0, turnTo = 0, form = 0, formTo = 0;
    let px = 9, py = 9, raf = 0, start = performance.now(), seen = true, last = start;
    function size() {
      const nextDpr = Math.min(devicePixelRatio || 1, 1.75);
      const nextW = canvas.clientWidth || 1, nextH = canvas.clientHeight || 1;
      const bw = Math.max(1, Math.round(nextW * nextDpr));
      const bh = Math.max(1, Math.round(nextH * nextDpr));
      if (bw === canvas.width && bh === canvas.height && nextW === W && nextH === H && nextDpr === dpr) return;
      dpr = nextDpr; W = nextW; H = nextH;
      canvas.width = bw;
      canvas.height = bh;
      gl.viewport(0, 0, bw, bh);
      if (!raf) return;
      cancelAnimationFrame(raf);
      raf = 0;
      draw(performance.now());
    }
    function draw(now) {
      const t = (now - start) / 1000;
      const dt = Math.min(0.12, (now - last) / 1000);
      last = now;
      mix = Math.min(1, (now - start) / 1600);
      const born = Math.max(0, 1 - (now - start) / 1100);
      noiseNow = noiseTo > 0.02 ? noiseNow + (noiseTo - noiseNow) * Math.min(1, dt * 4.2) : born;
      push += (pushTo - push) * Math.min(1, dt * 8);
      turn += (turnTo + Math.sin(t * 0.35) * 0.08 - turn) * Math.min(1, dt * 3.2);
      form += (formTo - form) * Math.min(1, dt * 6.5);
      const view = place();
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform1f(U.uTime, t);
      gl.uniform1f(U.uMix, mix);
      gl.uniform1f(U.uNoise, noiseNow);
      gl.uniform1f(U.uForm, form);
      gl.uniform1f(U.uAspect, W / H);
      gl.uniform1f(U.uPush, push);
      gl.uniform1f(U.uTurn, turn);
      gl.uniform1f(U.uScale, view.s);
      gl.uniform1f(U.uSize, Math.max(2.6, view.s * Math.min(W, H) * 0.0094) * dpr);
      gl.uniform1f(U.uNarrow, innerWidth <= 820 ? 1 : 0);
      gl.uniform2f(U.uShift, view.x, view.y);
      gl.uniform2f(U.uPoint, px, py);
      gl.uniform4f(U.uBox, view.box[0], view.box[1], view.box[2], view.box[3]);
      gl.drawArrays(gl.POINTS, 0, N);
      raf = onScreen() ? requestAnimationFrame(draw) : 0;
    }
    size();
    function onScreen() {
      const r = canvas.getBoundingClientRect();
      return r.width > 1 && r.height > 1 && r.bottom > 0 && r.top < innerHeight && !document.hidden;
    }
    function kick() {
      seen = onScreen();
      if (seen) { if (!raf) raf = requestAnimationFrame(draw); }
      else if (raf) { cancelAnimationFrame(raf); raf = 0; }
    }
    new ResizeObserver(() => { size(); kick(); }).observe(canvas);
    raf = requestAnimationFrame(draw);
    new IntersectionObserver(kick).observe(canvas);
    addEventListener("scroll", kick, { passive: true });
    addEventListener("resize", () => { size(); kick(); });
    document.fonts.ready.then(() => { size(); kick(); });
    document.addEventListener("visibilitychange", kick);
    return {
      point(x, y) {
        px = (x / W) * 2 - 1;
        py = 1 - (y / H) * 2;
        pushTo = 1;
        turnTo = px * 0.22;
      },
      leave() { pushTo = 0; turnTo = 0; },
      noise(k) { noiseTo = k; },
      form(k) { formTo = k; }
    };

    function place() {
      const fr = canvas.getBoundingClientRect();
      const box = glCanvas.getBoundingClientRect();
      const narrow = innerWidth <= 820;
      const focusX = box.left + box.width * (narrow ? 0.52 : 0.5);
      const open = stage.dataset.lid === "open";
      const focusY = box.top + box.height * (narrow ? (open ? 0.3 : 0.48) : (open ? 0.16 : 0.38));
      const x = ((focusX - fr.left) / Math.max(fr.width, 1)) * 2 - 1;
      const y = 1 - ((focusY - fr.top) / Math.max(fr.height, 1)) * 2;
      const stageW = Math.max(0.28, (box.right - box.left) / Math.max(fr.width, 1));
      const s = Math.min(narrow ? 0.42 : 0.72, Math.max(stageW * (innerWidth < 1200 ? 0.94 : 1.12), narrow ? 0.36 : 0.5)) * (1 - form * 0.04) * (innerWidth < 1200 && !narrow ? 0.88 : 1);
      const left = ((box.left - fr.left) / Math.max(fr.width, 1)) * 2 - 1;
      const right = ((box.right - fr.left) / Math.max(fr.width, 1)) * 2 - 1;
      const top = 1 - ((box.top - 18 - fr.top) / Math.max(fr.height, 1)) * 2;
      const bottom = 1 - ((box.bottom - fr.top) / Math.max(fr.height, 1)) * 2;
      return { x: x, y: y, s: s, box: [left, right, bottom, top] };
    }
  }

  function rng(seed) {
    return function () {
      seed |= 0;
      seed = seed + 0x6D2B79F5 | 0;
      let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  function shapePoints(shut, count, rand) {
    const c = document.createElement("canvas");
    c.width = 420; c.height = 420;
    const g = c.getContext("2d");
    g.fillStyle = "#fff";
    g.strokeStyle = "#fff";
    g.lineCap = "round";
    if (shut) {
      g.lineWidth = 26;
      g.beginPath(); g.ellipse(118, 214, 68, 16, 0, 0, Math.PI * 2); g.stroke();
      g.beginPath(); g.ellipse(302, 214, 68, 16, 0, 0, Math.PI * 2); g.stroke();
    } else {
      g.lineWidth = 24;
      g.beginPath(); g.ellipse(132, 210, 78, 108, 0, 0, Math.PI * 2); g.stroke();
      g.beginPath(); g.ellipse(288, 210, 78, 108, 0, 0, Math.PI * 2); g.stroke();
      g.beginPath(); g.ellipse(154, 232, 28, 34, 0, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.ellipse(310, 232, 28, 34, 0, 0, Math.PI * 2); g.fill();
      g.globalCompositeOperation = "destination-out";
      g.beginPath(); g.arc(162, 222, 6, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.arc(318, 222, 6, 0, Math.PI * 2); g.fill();
      g.globalCompositeOperation = "source-over";
    }
    const data = g.getImageData(0, 0, 420, 420).data;
    const pts = [];
    for (let y = 0; y < 420; y++) {
      for (let x = 0; x < 420; x++) {
        if (data[(y * 420 + x) * 4 + 3] > 80) pts.push([(x / 420 - 0.5) * 2, -(y / 420 - 0.5) * 2]);
      }
    }
    const out = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const p = pts.length ? pts[(rand() * pts.length) | 0] : [0, 0];
      out[i * 3] = p[0] + (rand() - 0.5) * 0.01;
      out[i * 3 + 1] = p[1] + (rand() - 0.5) * 0.01;
      out[i * 3 + 2] = (rand() - 0.5) * 0.14;
    }
    return out;
  }

  function makeScene(canvas, onDecide, opts) {
    const compact = !!(opts && opts.compact);
    const gl = canvas.getContext("webgl", { alpha: true, antialias: true, premultipliedAlpha: false });
    if (!gl) return null;
    const vert = `
      attribute vec3 aPos; attribute vec3 aN; attribute vec2 aUv;
      uniform mat4 uMVP; uniform mat4 uModel;
      varying vec3 vN; varying vec3 vW; varying vec2 vUv;
      void main(){
        vec4 w = uModel * vec4(aPos, 1.0);
        vW = w.xyz; vN = vec3(uModel * vec4(aN, 0.0)); vUv = aUv;
        gl_Position = uMVP * vec4(aPos, 1.0);
      }`;
    const frag = `
      precision mediump float;
      varying vec3 vN; varying vec3 vW; varying vec2 vUv;
      uniform vec3 uColor; uniform vec3 uEye; uniform sampler2D uTex;
      uniform float uTexel; uniform float uAlpha; uniform float uShine; uniform float uEmit; uniform float uShadow;
      void main(){
        if (uShadow > 0.5) {
          float r = length(vUv - 0.5) * 2.0;
          float a = smoothstep(1.0, 0.12, r) * uAlpha;
          gl_FragColor = vec4(0.16, 0.11, 0.2, a);
          return;
        }
        vec3 n = normalize(vN);
        vec3 light = normalize(vec3(-0.42, 0.9, 0.48));
        vec3 view = normalize(uEye - vW);
        vec3 fill = normalize(vec3(0.62, 0.18, 0.28));
        float diff = max(dot(n, light), 0.0);
        float bounce = max(dot(n, fill), 0.0);
        float rim = pow(1.0 - max(dot(n, view), 0.0), 2.4);
        vec3 halfv = normalize(light + view);
        float spec = pow(max(dot(n, halfv), 0.0), 96.0) * uShine;
        float sheen = pow(max(dot(n, halfv), 0.0), 10.0) * uShine * 0.34;
        float fres = pow(1.0 - max(dot(n, view), 0.0), 3.0);
        vec3 base = uColor;
        if (uTexel > 0.5) base = texture2D(uTex, vUv).rgb;
        vec3 lit = base * (0.34 + 0.52 * diff + 0.2 * bounce) + (spec + sheen) * vec3(1.0, 0.98, 0.95) + rim * vec3(0.55, 0.32, 0.4) + fres * vec3(0.28, 0.16, 0.2);
        vec3 col = mix(lit, base * (0.96 + 0.04 * diff) + spec * 0.18, uEmit);
        gl_FragColor = vec4(col, uAlpha);
      }`;
    function shader(type, src) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.warn(gl.getShaderInfoLog(s));
      return s;
    }
    const prog = gl.createProgram();
    gl.attachShader(prog, shader(gl.VERTEX_SHADER, vert));
    gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, frag));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
    gl.useProgram(prog);
    const loc = {
      pos: gl.getAttribLocation(prog, "aPos"),
      n: gl.getAttribLocation(prog, "aN"),
      uv: gl.getAttribLocation(prog, "aUv"),
      mvp: gl.getUniformLocation(prog, "uMVP"),
      model: gl.getUniformLocation(prog, "uModel"),
      color: gl.getUniformLocation(prog, "uColor"),
      eye: gl.getUniformLocation(prog, "uEye"),
      tex: gl.getUniformLocation(prog, "uTex"),
      texel: gl.getUniformLocation(prog, "uTexel"),
      alpha: gl.getUniformLocation(prog, "uAlpha"),
      shine: gl.getUniformLocation(prog, "uShine"),
      emit: gl.getUniformLocation(prog, "uEmit"),
      shadow: gl.getUniformLocation(prog, "uShadow")
    };
    gl.uniform1i(loc.tex, 0);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.clearColor(0, 0, 0, 0);

    const baseBox = mesh(slabGeo(2.28, 0.078, 1.56, 0.09, 8));
    const lidBox = mesh(slabGeo(2.28, 0.046, 1.52, 0.09, 8));
    const hingeBox = mesh(slabGeo(2.02, 0.03, 0.06, 0.02, 4));
    const phoneBox = mesh(slabGeo(1.16, 2.28, 0.09, 0.18, 6));
    const quad = mesh(quadGeo());
    const lidTex = texture(1024, 1024);
    const screenTex = texture(1024, 1024);
    const keyTex = texture(1024, 1024);
    const phoneTex = texture(640, 1280);
    paintKeys();

    const play = { lid: "closed", awake: true, asleep: false, answer: "", lidAngle: 0.08, wantLid: 0.08 };
    let yaw = -0.58, pitch = 0.46, yawTo = -0.58, pitchTo = 0.46;
    let heldYaw = null, heldPitch = null;
    let lookX = 0, lookY = 0, blink = 0, blinkUntil = 0;
    let lidKey = "", screenKey = "", phoneKey = "";
    let dragging = false, lastX = 0, lastY = 0, moved = 0, spin = 0, tip = 0;
    let phoneQuad = null;
    const eye = [0, 0, 0];

    canvas.addEventListener("pointerdown", (e) => {
      dragging = true; moved = 0; spin = 0; tip = 0; lastX = e.clientX; lastY = e.clientY;
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener("pointermove", (e) => {
      if (!dragging) return;
      const dx = e.clientX - lastX, dy = e.clientY - lastY;
      moved += Math.abs(dx) + Math.abs(dy);
      spin = dx * 0.008;
      tip = dy * 0.006;
      yawTo = clamp(yawTo + spin, -1.28, 0.28);
      pitchTo = clamp(pitchTo + tip, 0.28, 0.78);
      lastX = e.clientX; lastY = e.clientY;
    });
    canvas.addEventListener("pointerup", (e) => {
      dragging = false;
      if (moved >= 7) { heldYaw = yawTo; heldPitch = pitchTo; }
      else tapPhone(e);
    });
    canvas.addEventListener("pointercancel", () => { dragging = false; });

    let W = 1, H = 1, raf = 0, start = performance.now(), seen = true, last = start;
    let fitDist = 0, fitKey = "";
    function size() {
      const nextDpr = Math.min(devicePixelRatio || 1, 2);
      const nextW = canvas.clientWidth || 1, nextH = canvas.clientHeight || 1;
      const bw = Math.max(1, Math.round(nextW * nextDpr));
      const bh = Math.max(1, Math.round(nextH * nextDpr));
      if (bw === canvas.width && bh === canvas.height && nextW === W && nextH === H) return;
      W = nextW; H = nextH;
      canvas.width = bw;
      canvas.height = bh;
      gl.viewport(0, 0, bw, bh);
    }
    function frame(now) {
      const t = (now - start) / 1000;
      const dt = Math.min(0.12, (now - last) / 1000);
      last = now;
      if (now > blinkUntil && !play.asleep && Math.random() < 0.012) blinkUntil = now + 140;
      blink = play.asleep || now < blinkUntil ? 1 : 0;
      const nextLid = [lookX.toFixed(2), lookY.toFixed(2), blink, play.asleep].join("|");
      const nextScreen = [play.lid, play.awake, play.asleep, play.answer].join("|");
      if (nextLid !== lidKey) { lidKey = nextLid; paintLid(); }
      if (nextScreen !== screenKey) { screenKey = nextScreen; paintScreen(); paintPhone(); }
      play.lidAngle += (play.wantLid - play.lidAngle) * Math.min(1, dt * 8);
      if (!dragging) {
        yawTo = clamp(yawTo + spin, -1.28, 0.28);
        pitchTo = clamp(pitchTo + tip, 0.28, 0.78);
        spin *= Math.pow(0.9, dt * 60);
        tip *= Math.pow(0.86, dt * 60);
        yaw += (yawTo + Math.sin(t * 0.4) * 0.05 - yaw) * Math.min(1, dt * 6);
        pitch += (pitchTo - pitch) * Math.min(1, dt * 6);
      } else {
        yaw = yawTo; pitch = pitchTo;
      }
      const aspect = W / Math.max(H, 1);
      const openLid = play.lid === "open" || play.lidAngle < -0.35;
      const phoneView = compact ? W < 640 : innerWidth < 700;
      const phoneS = compact ? (phoneView ? 0.82 : 1.02) : phoneView ? 0.86 : W < 560 ? 0.94 : 1.04;
      const phoneX = compact ? (phoneView ? 0.98 : 1.62) : phoneView ? 0.8 : 1.1;
      const phoneY = compact ? (phoneView ? 0.9 : 0.84) : phoneView ? 0.98 : 1.12;
      const target = compact ? [phoneView ? 0.1 : 0.34, openLid ? 0.62 : 0.46, 0] : [phoneView ? 0.06 : 0.16, phoneView ? 0.52 : 0.58, 0];
      const corners = [
        [-1.28, -0.02, 0.92], [1.28, -0.02, 0.92], [-1.28, -0.02, -0.92], [1.28, 0.18, -0.92],
        [-1.2, openLid ? 1.62 : 0.28, -0.2], [1.2, openLid ? 1.62 : 0.28, 0.4]
      ];
      corners.push(
        [phoneX - 0.66 * phoneS, phoneY - 1.24 * phoneS, 0.2],
        [phoneX + 0.66 * phoneS, phoneY + 1.28 * phoneS, 0.72],
        [phoneX + 0.54 * phoneS, phoneY + 1.28 * phoneS, 0.2]
      );
      const proj = perspective(0.68, aspect, 0.1, 40);
      const fitYaw = heldYaw == null ? -0.58 : heldYaw;
      const fitPitch = heldPitch == null ? 0.46 : heldPitch;
      const nextFit = W + "x" + H + ":" + (openLid ? 1 : 0) + ":" + (phoneView ? 1 : 0) + ":" + fitYaw.toFixed(2) + ":" + fitPitch.toFixed(2);
      if (nextFit !== fitKey || !fitDist) {
        fitKey = nextFit;
        fitDist = 3.4;
        for (let pass = 0; pass < 14; pass++) {
          eye[0] = Math.sin(fitYaw) * Math.cos(fitPitch) * fitDist;
          eye[1] = Math.sin(fitPitch) * fitDist + 0.18;
          eye[2] = Math.cos(fitYaw) * Math.cos(fitPitch) * fitDist;
          const fitVp = mul(proj, lookAt(eye, target, [0, 1, 0]));
          let worst = 0;
          corners.forEach((corner) => {
            const spot = project(corner, fitVp);
            worst = Math.max(worst, Math.abs(spot[0] / W * 2 - 1), Math.abs(spot[1] / H * 2 - 1));
          });
          const fill = compact ? (phoneView ? 0.94 : 0.9) : phoneView ? 0.84 : 0.84;
          if (worst > fill) fitDist *= Math.min(1.22, Math.max(1.02, worst / (fill - 0.02)));
          else if (worst < fill - 0.035) fitDist *= Math.max(0.78, worst / (fill - 0.02));
          else break;
        }
      }
      const dist = fitDist;
      eye[0] = Math.sin(yaw) * Math.cos(pitch) * dist;
      eye[1] = Math.sin(pitch) * dist + 0.18;
      eye[2] = Math.cos(yaw) * Math.cos(pitch) * dist;
      const vp = mul(proj, lookAt(eye, target, [0, 1, 0]));
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.uniform3fv(loc.eye, eye);

      const shadow = mul(translate(0.04, -0.01, 0.12), mul(rotateX(-Math.PI / 2), scale(3.4, 2.3, 1)));
      drawMesh(quad, shadow, vp, [0.22, 0.12, 0.2], null, 0.28, 0, 0, 1);

      const base = translate(0, 0.055, 0);
      drawMesh(baseBox, base, vp, [0.78, 0.81, 0.86], null, 1, 1.7, 0, 0);
      const keys = mul(translate(0, 0.104, -0.05), mul(rotateX(-Math.PI / 2), scale(1.82, 0.88, 1)));
      drawMesh(quad, keys, vp, [1, 1, 1], keyTex, 1, 0.08, 0.4, 0);
      const pad = mul(translate(0, 0.104, 0.48), mul(rotateX(-Math.PI / 2), scale(0.7, 0.34, 1)));
      drawMesh(quad, pad, vp, [0.72, 0.75, 0.8], null, 1, 0.7, 0, 0);
      drawMesh(hingeBox, translate(0, 0.11, -0.76), vp, [0.55, 0.58, 0.64], null, 1, 1.1, 0, 0);

      const hinge = play.lidAngle;
      const lidModel = mul(translate(0, 0.11, -0.77), mul(rotateX(hinge), translate(0, 0.032, 0.75)));
      drawMesh(lidBox, lidModel, vp, [0.84, 0.86, 0.9], null, 1, 1.85, 0, 0);
      const face = mul(lidModel, mul(translate(0, 0.03, 0), mul(rotateX(-Math.PI / 2), scale(2.12, 1.4, 1))));
      drawMesh(quad, face, vp, [1, 1, 1], lidTex, 1, 0.16, 0.62, 0);
      const bezel = mul(lidModel, mul(translate(0, -0.028, 0), mul(rotateX(Math.PI / 2), scale(-2.16, 1.4, 1))));
      drawMesh(quad, bezel, vp, [0.08, 0.07, 0.1], null, 1, 0.4, 0, 0);
      const screen = mul(lidModel, mul(translate(0, -0.034, 0), mul(rotateX(Math.PI / 2), scale(-2.02, 1.28, 1))));
      drawMesh(quad, screen, vp, [1, 1, 1], screenTex, 1, 0.08, 1, 0);

      const asking = play.lid === "closed" && play.awake && !play.asleep && !play.answer;
      const buzz = asking && Math.sin(t * 2.1) > 0.55 ? Math.sin(t * 28) * 0.018 : 0;
      const bob = Math.sin(t * 1.35) * 0.045;
      const phoneTurn = mul(rotateY(phoneView ? -0.08 : -0.16), rotateZ(0.04 + buzz));
      const phone = mul(translate(phoneX + buzz, phoneY + bob, 0.52), mul(phoneTurn, scale(phoneS, phoneS, phoneS)));
      drawMesh(phoneBox, phone, vp, [0.09, 0.07, 0.13], null, 1, 0.7, 0, 0);
      const phoneFace = mul(phone, mul(translate(0, 0, 0.05), scale(1.02, 2.08, 1)));
      drawMesh(quad, phoneFace, vp, [1, 1, 1], phoneTex, 1, 0.06, 1, 0);
      phoneQuad = compact ? null : [
        project(mulPoint(phoneFace, [-0.5, -0.5, 0]), vp),
        project(mulPoint(phoneFace, [0.5, -0.5, 0]), vp),
        project(mulPoint(phoneFace, [0.5, 0.5, 0]), vp),
        project(mulPoint(phoneFace, [-0.5, 0.5, 0]), vp)
      ];

      raf = onScreen() ? requestAnimationFrame(frame) : 0;
    }
    size();
    function onScreen() {
      const r = canvas.getBoundingClientRect();
      return r.width > 1 && r.height > 1 && r.bottom > 0 && r.top < innerHeight && !document.hidden;
    }
    function kick() {
      seen = onScreen();
      if (seen) { if (!raf) raf = requestAnimationFrame(frame); }
      else if (raf) { cancelAnimationFrame(raf); raf = 0; }
    }
    new ResizeObserver(() => { size(); kick(); }).observe(canvas);
    raf = requestAnimationFrame(frame);
    new IntersectionObserver(kick).observe(canvas);
    addEventListener("scroll", kick, { passive: true });
    addEventListener("resize", () => { size(); kick(); });
    document.fonts.ready.then(() => { size(); kick(); });
    requestAnimationFrame(() => { size(); kick(); });
    document.addEventListener("visibilitychange", kick);

    function drawMesh(m, model, vp, color, tex, alpha, shine, emit, shadow) {
      gl.uniformMatrix4fv(loc.model, false, model);
      gl.uniformMatrix4fv(loc.mvp, false, mul(vp, model));
      gl.uniform3fv(loc.color, color);
      gl.uniform1f(loc.alpha, alpha);
      gl.uniform1f(loc.shine, shine);
      gl.uniform1f(loc.emit, emit || 0);
      gl.uniform1f(loc.shadow, shadow || 0);
      gl.uniform1f(loc.texel, tex ? 1 : 0);
      if (tex) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex); }
      gl.bindBuffer(gl.ARRAY_BUFFER, m.buf);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.idx);
      gl.enableVertexAttribArray(loc.pos);
      gl.enableVertexAttribArray(loc.n);
      gl.enableVertexAttribArray(loc.uv);
      gl.vertexAttribPointer(loc.pos, 3, gl.FLOAT, false, 32, 0);
      gl.vertexAttribPointer(loc.n, 3, gl.FLOAT, false, 32, 12);
      gl.vertexAttribPointer(loc.uv, 2, gl.FLOAT, false, 32, 24);
      gl.drawElements(gl.TRIANGLES, m.count, gl.UNSIGNED_SHORT, 0);
    }

    function paintLid() {
      const c = lidTex.canvas, g = c.getContext("2d");
      const S = c.width / 512;
      g.setTransform(S, 0, 0, S, 0, 0);
      const shell = g.createLinearGradient(0, 0, 512, 512);
      shell.addColorStop(0, "#f7f8fb");
      shell.addColorStop(0.45, "#e4e8ef");
      shell.addColorStop(1, "#c9d0dc");
      g.fillStyle = shell;
      g.fillRect(0, 0, 512, 512);
      g.strokeStyle = "rgba(255,255,255,.18)";
      g.lineWidth = 1;
      for (let i = 0; i < 42; i++) {
        g.beginPath();
        g.moveTo(0, 8 + i * 12);
        g.lineTo(512, 2 + i * 12);
        g.stroke();
      }
      g.fillStyle = "rgba(255,255,255,.62)";
      g.fillRect(18, 16, 476, 10);
      g.fillStyle = "#2b2138";
      g.beginPath(); g.arc(256, 28, 5, 0, Math.PI * 2); g.fill();
      g.fillStyle = "#8ea0b8";
      g.beginPath(); g.arc(256, 28, 2.2, 0, Math.PI * 2); g.fill();
      const asleep = play.asleep;
      drawEye(g, 164, 246, lookX, lookY, blink, asleep);
      drawEye(g, 348, 246, lookX, lookY, blink, asleep);
      g.fillStyle = "#ffb3cd";
      g.globalAlpha = asleep ? 0.35 : 0.8;
      g.beginPath(); g.ellipse(118, 318, 16, 8, 0, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.ellipse(394, 318, 16, 8, 0, 0, Math.PI * 2); g.fill();
      g.globalAlpha = 1;
      g.fillStyle = play.asleep ? "#c45d86" : "#3ecf6a";
      g.beginPath(); g.arc(456, 456, 9, 0, Math.PI * 2); g.fill();
      g.setTransform(1, 0, 0, 1, 0, 0);
      upload(lidTex);
    }
    function paintScreen() {
      const c = screenTex.canvas, g = c.getContext("2d");
      const S = c.width / 512;
      g.setTransform(S, 0, 0, S, 0, 0);
      g.fillStyle = "#0e0a14";
      g.fillRect(0, 0, 512, 512);
      g.save();
      g.translate(512, 0);
      g.scale(-1, 1);
      g.fillStyle = play.asleep ? "#241c2c" : "#17101f";
      g.fillRect(16, 16, 480, 480);
      g.fillStyle = "#2a2036";
      g.fillRect(16, 16, 480, 52);
      g.fillStyle = "#ffd6e4";
      g.font = "700 20px Nunito Sans, sans-serif";
      g.textAlign = "left";
      g.fillText("Reeisawake", 36, 50);
      g.fillStyle = play.awake ? "#3ecf6a" : "#c45d86";
      g.beginPath(); g.arc(462, 42, 8, 0, Math.PI * 2); g.fill();
      g.fillStyle = "#fffaf4";
      g.font = "600 42px Fredoka, sans-serif";
      g.textAlign = "center";
      g.fillText(play.awake ? "Claude stays reachable" : "The Mac is asleep", 256, 228);
      g.fillStyle = "#ffd6e4";
      g.font = "700 26px Nunito Sans, sans-serif";
      g.fillText("Your laptop stays awake,", 256, 286);
      g.fillText("so you don't have to.", 256, 318);
      g.fillStyle = play.awake ? "#d6f5e1" : "#ffd6e4";
      round(g, 86, 360, 340, 52, 26, play.awake ? "#d6f5e1" : "#ffd6e4");
      g.fillStyle = "#2b2138";
      g.font = "800 18px Nunito Sans, sans-serif";
      g.fillText(play.awake ? "Awake with the lid shut" : "Sleeping now", 256, 393);
      g.restore();
      g.setTransform(1, 0, 0, 1, 0, 0);
      upload(screenTex);
    }
    function paintPhone() {
      const c = phoneTex.canvas, g = c.getContext("2d");
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.fillStyle = "#1a1222";
      g.fillRect(0, 0, c.width, c.height);
      g.fillStyle = "#fffaf4";
      round(g, 18, 18, c.width - 36, c.height - 36, 48, "#fffaf4");
      g.fillStyle = "#2b2138";
      round(g, 248, 46, 144, 28, 14, "#2b2138");
      g.fillStyle = "#b84a78";
      g.font = "700 48px Fredoka, sans-serif";
      g.textAlign = "center";
      g.fillText("Reeisawake", 320, 148);
      let card = "#d6f5e1", title = "Allow this?", sub = "npm run deploy";
      let note = "Tap Allow or Deny.";
      if (play.lid === "open") { card = "#d9ecff"; title = "Lid is open"; sub = "Mac is awake"; note = "Close the lid to decide here."; }
      else if (play.asleep) { card = "#ffd6e4"; title = "Mac asleep"; sub = "Phone lost it"; note = "Turn Reeisawake back on."; }
      else if (play.answer === "allowed") { card = "#d6f5e1"; title = "Allowed"; sub = "Claude continues"; note = "Saved on your phone."; }
      else if (play.answer === "denied") { card = "#ffd6e4"; title = "Denied"; sub = "Command stopped"; note = "Risky work waits for you."; }
      round(g, 36, 190, 568, 430, 40, card);
      g.fillStyle = "#2b2138";
      g.font = "800 54px Nunito Sans, sans-serif";
      g.textAlign = "center";
      g.fillText(title, 320, 356);
      g.fillStyle = "#5e5470";
      g.font = "700 42px JetBrains Mono, monospace";
      g.fillText(sub, 320, 444);
      g.fillStyle = "#5e5470";
      g.font = "700 32px Nunito Sans, sans-serif";
      g.textAlign = "center";
      g.fillText(note, 320, 530);
      if (play.lid === "closed" && !play.asleep && !play.answer) {
        round(g, 48, 860, 250, 112, 56, "#2b2138");
        round(g, 342, 860, 250, 112, 56, "#fff");
        g.strokeStyle = "#2b2138"; g.lineWidth = 6;
        g.beginPath();
        g.moveTo(398, 860); g.arcTo(592, 860, 592, 972, 56); g.arcTo(592, 972, 342, 972, 56); g.arcTo(342, 972, 342, 860, 56); g.arcTo(342, 860, 592, 860, 56); g.closePath();
        g.stroke();
        g.fillStyle = "#fff"; g.font = "800 46px Nunito Sans, sans-serif"; g.textAlign = "center";
        g.fillText("Allow", 173, 930);
        g.fillStyle = "#2b2138";
        g.fillText("Deny", 467, 930);
      }
      g.setTransform(1, 0, 0, 1, 0, 0);
      upload(phoneTex);
    }
    function paintKeys() {
      const g = keyTex.canvas.getContext("2d");
      const S = keyTex.canvas.width / 512;
      g.setTransform(S, 0, 0, S, 0, 0);
      g.fillStyle = "#9aa6b6";
      g.fillRect(0, 0, 512, 512);
      round(g, 8, 10, 496, 300, 16, "#8d99aa");
      for (let row = 0; row < 5; row++) {
        for (let col = 0; col < 13; col++) {
          const wide = row === 4 && col === 6;
          round(g, 16 + col * 37, 22 + row * 54, wide ? 68 : 29, 40, 8, row === 0 ? "#fbfcfe" : "#eef1f6");
          g.fillStyle = "rgba(43,33,56,.08)";
          g.fillRect(18 + col * 37, 56 + row * 54, wide ? 64 : 25, 4);
          if (wide) col++;
        }
      }
      round(g, 168, 330, 176, 28, 10, "#d5dce6");
      g.setTransform(1, 0, 0, 1, 0, 0);
      upload(keyTex);
    }

    function tapPhone(e) {
      if (!phoneQuad || play.lid !== "closed" || play.asleep || play.answer) return;
      const box = canvas.getBoundingClientRect();
      const x = e.clientX - box.left, y = e.clientY - box.top;
      if (!inside(phoneQuad, x, y)) return;
      const mid = (phoneQuad[0][0] + phoneQuad[1][0]) / 2;
      if (onDecide) onDecide(x < mid);
    }
    function inside(quad, x, y) {
      let hit = false;
      for (let i = 0, j = quad.length - 1; i < quad.length; j = i++) {
        const xi = quad[i][0], yi = quad[i][1], xj = quad[j][0], yj = quad[j][1];
        if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / ((yj - yi) || 1e-6) + xi) hit = !hit;
      }
      return hit;
    }
    function mulPoint(m, p) {
      return [
        m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
        m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
        m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]
      ];
    }
    function project(p, vp) {
      const x = vp[0] * p[0] + vp[4] * p[1] + vp[8] * p[2] + vp[12];
      const y = vp[1] * p[0] + vp[5] * p[1] + vp[9] * p[2] + vp[13];
      const w = vp[3] * p[0] + vp[7] * p[1] + vp[11] * p[2] + vp[15] || 1;
      return [(x / w * 0.5 + 0.5) * W, (1 - (y / w * 0.5 + 0.5)) * H];
    }

    return {
      wake() { kick(); },
      setPlay(next) {
        play.lid = next.lid;
        play.awake = next.awake;
        play.asleep = next.asleep;
        play.answer = next.answer;
        play.wantLid = next.lid === "open" ? -1.72 : 0.06;
        kick();
      },
      look(x, y) {
        lookX = (x - 0.5) * 2;
        lookY = (y - 0.5) * 2;
        if (!dragging) {
          const baseYaw = heldYaw == null ? -0.58 : heldYaw;
          const basePitch = heldPitch == null ? 0.46 : heldPitch;
          yawTo = clamp(baseYaw + (x - 0.5) * (heldYaw == null ? 0.62 : 0.16), -1.28, 0.28);
          pitchTo = clamp(basePitch - (y - 0.5) * (heldPitch == null ? 0.24 : 0.1), 0.28, 0.78);
        }
      }
    };

    function texture(width, height) {
      const c = document.createElement("canvas");
      c.width = width; c.height = height;
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      tex.canvas = c;
      return tex;
    }
    function upload(tex) {
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, tex.canvas);
    }
    function mesh(geo) {
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, geo.data, gl.STATIC_DRAW);
      const idx = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idx);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, geo.idx, gl.STATIC_DRAW);
      return { buf: buf, idx: idx, count: geo.idx.length };
    }
  }

  function drawEye(g, x, y, lx, ly, blink, asleep) {
    g.save();
    g.translate(x, y);
    g.fillStyle = "#fff";
    g.strokeStyle = "#2b2138";
    g.lineWidth = 8;
    g.beginPath();
    g.ellipse(0, 0, 84, blink ? 14 : asleep ? 22 : 108, 0, 0, Math.PI * 2);
    g.fill(); g.stroke();
    if (!blink && !asleep) {
      g.fillStyle = "#2b2138";
      g.beginPath();
      g.arc(lx * 22, 14 + ly * 16, 28, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = "#fff";
      g.beginPath();
      g.arc(lx * 20 + 8, 4 + ly * 14, 7, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();
  }
  function round(g, x, y, w, h, r, fill) {
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
    g.fillStyle = fill;
    g.fill();
  }
  function wrap(g, text, x, y, width, line) {
    const words = text.split(" ");
    let row = "";
    words.forEach((word) => {
      const next = row ? row + " " + word : word;
      if (g.measureText(next).width > width) { g.fillText(row, x, y); y += line; row = word; }
      else row = next;
    });
    if (row) g.fillText(row, x, y);
  }
  function clamp(x, a, b) { return Math.min(b, Math.max(a, x)); }

  function slabGeo(w, h, d, radius, segments) {
    const hw = w / 2, hh = h / 2, hd = d / 2;
    const r = Math.min(radius, hw - 0.01, hd - 0.01);
    const seg = Math.max(3, segments | 0);
    const ring = [];
    const corners = [
      [hw - r, hd - r, 0],
      [-hw + r, hd - r, Math.PI / 2],
      [-hw + r, -hd + r, Math.PI],
      [hw - r, -hd + r, Math.PI * 1.5]
    ];
    corners.forEach((corner) => {
      for (let i = 0; i <= seg; i++) {
        const a = corner[2] + (i / seg) * (Math.PI / 2);
        ring.push([corner[0] + Math.cos(a) * r, corner[1] + Math.sin(a) * r, Math.cos(a), Math.sin(a)]);
      }
    });
    const data = [], idx = [];
    const push = (x, y, z, nx, ny, nz, u, v) => {
      data.push(x, y, z, nx, ny, nz, u, v);
      return data.length / 8 - 1;
    };
    const top = ring.map((p) => push(p[0], hh, p[1], 0, 1, 0, p[0] / w + 0.5, p[1] / d + 0.5));
    const bot = ring.map((p) => push(p[0], -hh, p[1], 0, -1, 0, p[0] / w + 0.5, 0.5 - p[1] / d));
    const mid = push(0, hh, 0, 0, 1, 0, 0.5, 0.5);
    const midB = push(0, -hh, 0, 0, -1, 0, 0.5, 0.5);
    for (let i = 0; i < ring.length; i++) {
      const n = (i + 1) % ring.length;
      idx.push(mid, top[i], top[n]);
      idx.push(midB, bot[n], bot[i]);
    }
    for (let i = 0; i < ring.length; i++) {
      const n = (i + 1) % ring.length;
      const a = ring[i], b = ring[n];
      const u0 = i / ring.length, u1 = (i + 1) / ring.length;
      const i0 = push(a[0], -hh, a[1], a[2], 0, a[3], u0, 0);
      const i1 = push(b[0], -hh, b[1], b[2], 0, b[3], u1, 0);
      const i2 = push(b[0], hh, b[1], b[2], 0, b[3], u1, 1);
      const i3 = push(a[0], hh, a[1], a[2], 0, a[3], u0, 1);
      idx.push(i0, i1, i2, i0, i2, i3);
    }
    return { data: new Float32Array(data), idx: new Uint16Array(idx) };
  }

  function boxGeo(w, h, d) {
    const x = w / 2, y = h / 2, z = d / 2;
    const faces = [
      [[-x, -y, z], [x, -y, z], [x, y, z], [-x, y, z], [0, 0, 1]],
      [[x, -y, -z], [-x, -y, -z], [-x, y, -z], [x, y, -z], [0, 0, -1]],
      [[-x, y, z], [x, y, z], [x, y, -z], [-x, y, -z], [0, 1, 0]],
      [[-x, -y, -z], [x, -y, -z], [x, -y, z], [-x, -y, z], [0, -1, 0]],
      [[x, -y, z], [x, -y, -z], [x, y, -z], [x, y, z], [1, 0, 0]],
      [[-x, -y, -z], [-x, -y, z], [-x, y, z], [-x, y, -z], [-1, 0, 0]]
    ];
    const data = [], idx = [];
    faces.forEach((f, fi) => {
      const uv = [[0, 0], [1, 0], [1, 1], [0, 1]];
      f.slice(0, 4).forEach((p, i) => data.push(p[0], p[1], p[2], f[4][0], f[4][1], f[4][2], uv[i][0], uv[i][1]));
      const o = fi * 4;
      idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
    });
    return { data: new Float32Array(data), idx: new Uint16Array(idx) };
  }
  function quadGeo() {
    const data = new Float32Array([
      -0.5, -0.5, 0, 0, 0, 1, 0, 0,
      0.5, -0.5, 0, 0, 0, 1, 1, 0,
      0.5, 0.5, 0, 0, 0, 1, 1, 1,
      -0.5, 0.5, 0, 0, 0, 1, 0, 1
    ]);
    return { data: data, idx: new Uint16Array([0, 1, 2, 0, 2, 3]) };
  }
  function perspective(fovy, aspect, near, far) {
    const f = 1 / Math.tan(fovy / 2), o = new Float32Array(16);
    o[0] = f / aspect; o[5] = f; o[10] = (far + near) / (near - far); o[11] = -1; o[14] = (2 * far * near) / (near - far);
    return o;
  }
  function lookAt(eye, target, up) {
    let zx = eye[0] - target[0], zy = eye[1] - target[1], zz = eye[2] - target[2];
    let len = Math.hypot(zx, zy, zz) || 1; zx /= len; zy /= len; zz /= len;
    let xx = up[1] * zz - up[2] * zy, xy = up[2] * zx - up[0] * zz, xz = up[0] * zy - up[1] * zx;
    len = Math.hypot(xx, xy, xz) || 1; xx /= len; xy /= len; xz /= len;
    const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
    const o = new Float32Array(16);
    o[0] = xx; o[1] = yx; o[2] = zx; o[4] = xy; o[5] = yy; o[6] = zy; o[8] = xz; o[9] = yz; o[10] = zz;
    o[12] = -(xx * eye[0] + xy * eye[1] + xz * eye[2]);
    o[13] = -(yx * eye[0] + yy * eye[1] + yz * eye[2]);
    o[14] = -(zx * eye[0] + zy * eye[1] + zz * eye[2]);
    o[15] = 1;
    return o;
  }
  function mul(a, b) {
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
      o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    }
    return o;
  }
  function translate(x, y, z) {
    const o = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
    o[12] = x; o[13] = y; o[14] = z; return o;
  }
  function scale(x, y, z) {
    const o = new Float32Array(16); o[0] = x; o[5] = y; o[10] = z; o[15] = 1; return o;
  }
  function rotateX(a) {
    const c = Math.cos(a), s = Math.sin(a), o = new Float32Array(16);
    o[0] = 1; o[5] = c; o[6] = s; o[9] = -s; o[10] = c; o[15] = 1; return o;
  }
  function rotateY(a) {
    const c = Math.cos(a), s = Math.sin(a), o = new Float32Array(16);
    o[0] = c; o[2] = -s; o[5] = 1; o[8] = s; o[10] = c; o[15] = 1; return o;
  }
  function rotateZ(a) {
    const c = Math.cos(a), s = Math.sin(a), o = new Float32Array(16);
    o[0] = c; o[1] = s; o[4] = -s; o[5] = c; o[10] = 1; o[15] = 1; return o;
  }
})();
