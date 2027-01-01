/** Deck Art Director · V4. GSAP / Anchor Deck / 分段动效预览。 */
(() => {
  if (window.ClickPresenter) return;

  const G = window.gsap || null;
  if (G) {
    try {
      const plugins = [
        window.SplitText,
        window.Flip,
        window.DrawSVGPlugin,
        window.MorphSVGPlugin,
        window.ScrambleTextPlugin,
        window.CustomEase,
      ].filter(Boolean);
      if (plugins.length) G.registerPlugin(...plugins);
    } catch (err) {
      console.warn("[ClickPresenter] GSAP plugin register warning:", err);
    }
  }

  const EASE_SHARP = window.CustomEase
    ? window.CustomEase.create("dadSharp", "M0,0 C0.12,0.88 0.22,1 1,1")
    : "power4.out";
  window.CustomEase?.create("dadSlam", "M0,0 C0.08,0.92 0.26,1.08 0.56,1.02 0.78,0.99 0.9,1 1,1");

  const INTERACTIVE_SELECTOR = [
    "a",
    "button",
    "input",
    "textarea",
    "select",
    "option",
    "label",
    "summary",
    "video",
    "audio",
    "[contenteditable='true']",
    "[data-interactive]",
    "[data-html-deck-editor-ui]",
    ".dad-hud",
    ".dad-overview",
  ].join(",");

  const engine = window.DeckMotion;
  let studio = null;
  let playing = null;
  let replayTimer = null;
  function stopClip() {
    clearTimeout(replayTimer);
    if (!playing) return;
    cancelAnimationFrame(playing.id);
    playing.clip.dispose();
    playing = null;
  }
  function playClip(slide, step, instant = false) {
    stopClip();
    if (instant || !engine || !G || isEditing() || studio?.active || prefersReducedMotion()) return;
    const items = engine.entries(slide, getStepGroups(slide), step);
    runClip(engine.makeClip(items, undefined, slide, step), step);
  }
  function runClip(clip, step) {
    if (!clip.duration) {
      clip.dispose();
      return;
    }
    const start = performance.now();
    const run = { clip, step, start, id: 0 };
    function tick(now) {
      if (playing !== run) return;
      const t = (now - start) / 1000;
      if (t >= clip.duration) {
        run.clip.dispose();
        playing = null;
        return;
      }
      clip.seek(t);
      run.id = requestAnimationFrame(tick);
    }
    playing = run;
    run.id = requestAnimationFrame(tick);
  }

  function prefersReducedMotion() {
    return Boolean(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }

  function isEditing() {
    return Boolean(
      window.editor?.isActive ||
      document.body?.classList.contains("editing") ||
      document.body?.classList.contains("editor-on"),
    );
  }

  function isTypingTarget(target) {
    if (!(target instanceof Element)) return false;
    if (target.isContentEditable) return true;
    return /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName);
  }

  function getStage() {
    return document.querySelector("deck-stage#deckStage, deck-stage");
  }

  function getSlides(stage) {
    if (!stage) return [];
    return Array.from(stage.children).filter((el) => {
      const tag = el.tagName;
      return tag !== "TEMPLATE" && tag !== "SCRIPT" && tag !== "STYLE";
    });
  }

  function getStepGroups(slide) {
    if (!slide) return [];
    const nodes = Array.from(slide.querySelectorAll("[data-step]"));
    const map = new Map();
    for (const el of nodes) {
      const raw = Number(el.getAttribute("data-step"));
      const order = Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 1;
      if (!map.has(order)) map.set(order, []);
      map.get(order).push(el);
    }
    const groups = Array.from(map.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([order, list]) => ({ order, list }));
    const n=window.DadCues?.steps(slide) || 0;
    while(groups.length<n)groups.push({order:groups.length+1,list:[]});
    return groups;
  }

  function snapshotMorphRects(slide) {
    const rects = new Map();
    if (!slide) return rects;
    slide.querySelectorAll("[data-morph]").forEach((el) => {
      const id = (el.getAttribute("data-morph") || "").trim();
      if (!id) return;
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0 && !el.closest("[data-step]:not([data-step-shown])")) rects.set(id, r);
    });
    return rects;
  }

  function isControl(e) {
    return e.composedPath().some(node => node instanceof Element &&
      (node.matches(INTERACTIVE_SELECTOR) || node.matches(".overlay, .btn")));
  }

  // Session-only presenter ink. Keep both the backing surface and its cursor
  // outside the slide tree, so neither history nor a saved deck contains marks.
  function mountInk(stage, hud, flashHud) {
    const colors = {朱红:"#ff5347", 金黄:"#ffcd38", 薄荷:"#48edb3", 天蓝:"#54baff", 白色:"#ffffff"};
    const storageKey = "dad.presenter.ink.v1";
    const prefs = {color:colors.朱红, size:5, hold:1.2, glow:true};
    const tool = document.createElement("div");
    tool.className = "dad-ink-tool";
    tool.innerHTML = `
      <label class="dad-ink-enable" title="左拖圈画 · 右拖画框 · 右击清除">
        <input type="checkbox" id="dadInkToggle" autocomplete="off">圈画
      </label>
      <button type="button" id="dadInkOptions" title="圈画设置" aria-label="圈画设置" aria-expanded="false" aria-controls="dadInkPanel">
        <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><path d="M2 4l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>
      </button>
      <div id="dadInkPanel" role="group" aria-label="圈画设置" hidden>
        <div class="dad-ink-row"><b>画笔颜色</b>
          <div class="dad-ink-colors">${Object.entries(colors).map(([name,c]) =>
            `<button type="button" data-ink-color="${c}" style="--swatch:${c}" title="${name}" aria-label="${name}"></button>`).join("")}</div>
        </div>
        <label class="dad-ink-row">粗细<input id="dadInkSize" type="range" min="2" max="12" step="1" autocomplete="off"><output for="dadInkSize"></output></label>
        <label class="dad-ink-row">停留<input id="dadInkHold" type="range" min=".3" max="5" step=".1" autocomplete="off"><output for="dadInkHold"></output></label>
        <label class="dad-ink-row">柔光<input id="dadInkGlow" type="checkbox" autocomplete="off"></label>
        <div class="dad-ink-hint">左拖圈画　右拖画框　右击清除</div>
      </div>`;
    hud.appendChild(tool);
    const find = id => tool.querySelector("#dadInk" + id);
    const toggle = find("Toggle"), options = find("Options"), panel = find("Panel");
    const size = find("Size"), hold = find("Hold"), glow = find("Glow");
    const swatches = tool.querySelectorAll("[data-ink-color]");
    const layer = document.createElement("div");
    layer.className = "dad-ink-layer export-hidden";
    layer.setAttribute("data-html-deck-editor-ui", "");
    layer.setAttribute("aria-hidden", "true");
    const cursor = document.createElement("style"), canvas = document.createElement("canvas");
    layer.append(cursor, canvas);
    const ctx = canvas.getContext("2d");
    let loaded = false;
    function reflect() {
      tool.style.setProperty("--pen", prefs.color);
      for (const b of swatches) b.setAttribute("aria-pressed", String(b.dataset.inkColor === prefs.color));
      size.value = prefs.size;
      hold.value = prefs.hold;
      glow.checked = prefs.glow;
      size.nextElementSibling.textContent = prefs.size + " px";
      hold.nextElementSibling.textContent = prefs.hold.toFixed(1) + " 秒";
      const dot = `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"><circle cx="10" cy="10" r="5" fill="${prefs.color}" stroke="#17191d" stroke-width="3"/><circle cx="10" cy="10" r="5" fill="none" stroke="white" stroke-width="1.5"/></svg>`;
      cursor.textContent = `deck-stage {cursor:url("data:image/svg+xml,${encodeURIComponent(dot)}") 10 10,crosshair; user-select:none}`;
    }
    // Don't touch storage at all on an ordinary offline playback.
    function loadPrefs() {
      if (loaded) return;
      loaded = true;
      try {
        const p = JSON.parse(localStorage.getItem(storageKey) || "{}");
        if (Object.values(colors).includes(p.color)) prefs.color = p.color;
        if (Number.isInteger(p.size) && p.size >= 2 && p.size <= 12) prefs.size = p.size;
        if (Number.isFinite(p.hold) && p.hold >= .3 && p.hold <= 5) prefs.hold = p.hold;
        if (typeof p.glow === "boolean") prefs.glow = p.glow;
      } catch { /* Storage may be disabled for local files. */ }
      reflect();
    }
    function savePrefs() {
      reflect();
      try { localStorage.setItem(storageKey, JSON.stringify(prefs)); } catch { /* session only */ }
    }
    for (const b of swatches) b.onclick = () => { prefs.color = b.dataset.inkColor; savePrefs(); };
    panel.oninput = () => {
      prefs.size = size.valueAsNumber;
      prefs.hold = hold.valueAsNumber;
      prefs.glow = glow.checked;
      savePrefs();
    };
    function setPanel(open) {
      if (open) loadPrefs();
      panel.hidden = !open;
      options.setAttribute("aria-expanded", String(open));
      if (open) flashHud();
    }
    options.onclick = e => {
      setPanel(panel.hidden);
      if (e.detail) options.blur();
    };
    tool.addEventListener("keydown", e => {
      if (e.key === "Escape") { setPanel(false); options.focus(); }
      e.stopPropagation();
    }, true);

    // Coordinates are viewport CSS pixels, independent of the deck's fit and
    // camera transform. Allocate device pixels only when the pen is enabled.
    const marks = [];
    let drag = null, frame = 0, timer = 0, fadeStart = null, blockedClick = null;
    function fit() {
      const scale = Math.min(devicePixelRatio || 1, 2);
      canvas.width = Math.round(innerWidth * scale);
      canvas.height = Math.round(innerHeight * scale);
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      ctx.lineCap = ctx.lineJoin = "round";
    }
    function drawMark(mark, trim) {
      const {points, color, size, glow, rect} = mark;
      const start = points[0], end = points.at(-1);
      ctx.strokeStyle = color;
      ctx.lineWidth = size;
      ctx.shadowColor = color;
      ctx.shadowBlur = glow ? size * 1.5 * ctx.getTransform().a : 0;
      ctx.beginPath();
      if (rect) {
        const w = end.x - start.x, h = end.y - start.y;
        const r = Math.min(7, Math.abs(w) / 2, Math.abs(h) / 2);
        const length = 2 * (Math.abs(w) + Math.abs(h)) + (2 * Math.PI - 8) * r;
        ctx.roundRect(start.x, start.y, w, h, r);
        if (trim) {
          ctx.setLineDash([length * (1 - trim), length * 2]);
          ctx.lineDashOffset = -length * trim;
        }
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.lineDashOffset = 0;
        return;
      }
      // Trim by distance, so slowly drawn corners disappear at the same speed.
      const cut = end.dist * trim;
      let i = 1;
      while (i < points.length - 1 && points[i].dist < cut) i++;
      const a = points[i-1], b = points[i], t = (cut-a.dist) / (b.dist-a.dist);
      const x = a.x + (b.x-a.x)*t, y = a.y + (b.y-a.y)*t;
      function path(variable) {
        ctx.beginPath();
        ctx.moveTo(x, y);
        for (let j=i; j<points.length; j++) {
          const p = points[j], q = points[j+1] || p;
          const mx = (p.x+q.x)/2, my = (p.y+q.y)/2;
          ctx.quadraticCurveTo(p.x, p.y, mx, my);
          if (variable) {
            ctx.lineWidth = p.width;
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(mx, my);
          }
        }
        if (!variable) ctx.stroke();
      }
      // One continuous glow under the pressure strokes avoids bright joints.
      if (glow) { ctx.lineWidth = size * .65; path(false); ctx.shadowBlur = 0; }
      path(true);
    }
    function paint(now) {
      frame = 0;
      const k = fadeStart === null ? 0 : Math.min(1, Math.max(0, (now - fadeStart) / 600));
      ctx.clearRect(0, 0, innerWidth, innerHeight);
      if (k === 1) { marks.length = 0; fadeStart = null; return; }
      const trim = k*k*(3-2*k);
      canvas.style.opacity = String(1 - k*k);
      for (const mark of marks) drawMark(mark, trim);
      if (fadeStart !== null) requestPaint();
    }
    function requestPaint() {
      if (!frame) frame = requestAnimationFrame(paint);
    }
    function clear() {
      const id = drag?.id;
      if (drag?.mark) blockedClick = id;
      drag = null;
      if (id != null && stage.hasPointerCapture(id)) stage.releasePointerCapture(id);
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      frame = 0;
      fadeStart = null;
      marks.length = 0;
      if (layer.isConnected) ctx.clearRect(0, 0, innerWidth, innerHeight);
    }
    function disable() {
      setPanel(false);
      toggle.checked = false;
      if (!layer.isConnected) return;
      clear();
      layer.remove();
      canvas.width = canvas.height = 1;
    }
    toggle.checked = false;
    toggle.onchange = () => {
      toggle.blur();
      if (!toggle.checked) { disable(); return; }
      loadPrefs();
      window.ClickPresenter?.autoplay?.stop();
      document.body.appendChild(layer);
      fit();
      flashHud();
    };

    function onSlide(e) {
      if (!layer.isConnected || !e.composedPath().includes(stage)) return false;
      // Left-clicks on links and controls still belong to the deck. A right
      // drag may frame the control itself, including an interactive chart.
      if (e.button === 2 || e.type === "contextmenu")
        return !e.composedPath().some(n => n instanceof Element && n.matches(".overlay,[data-html-deck-editor-ui]"));
      return !isControl(e);
    }
    window.addEventListener("pointerdown", e => {
      if (!e.isPrimary) return;
      blockedClick = null;
      if (!panel.hidden && !tool.contains(e.target)) {
        setPanel(false);
        // A click dismissing the palette must not advance the talk.
        if (!isControl(e)) blockedClick = e.pointerId;
      }
      if (!onSlide(e) || e.pointerType === "touch" || ![0,2].includes(e.button)) return;
      e.preventDefault();
      stage.setPointerCapture(e.pointerId);
      drag = {id:e.pointerId, button:e.button, start:{x:e.clientX,y:e.clientY,time:e.timeStamp,dist:0}};
    }, true);
    function sample(e) {
      const {start, button} = drag;
      const x = e.clientX, y = e.clientY;
      if (!drag.mark) {
        // Latch once the pointer leaves the dead zone, even for a closed loop.
        if (Math.hypot(x-start.x, y-start.y) <= 5) return;
        clearTimeout(timer);
        if (fadeStart !== null) { marks.length = 0; fadeStart = null; }
        drag.mark = {...prefs, rect:button === 2, points:[start]};
        marks.push(drag.mark);
        hud.removeAttribute("data-visible");
      }
      const {points, rect, size} = drag.mark;
      if (rect) points[1] = {x,y};
      else {
        const prev = points.at(-1), d = Math.hypot(x-prev.x, y-prev.y);
        if (d < 1) return;
        const speed = d / Math.max(1, e.timeStamp - prev.time);
        const width = .65 * (prev.width || size) + .35 * size * (.75 + .4/(1+speed));
        points.push({x,y,width,dist:prev.dist+d,time:e.timeStamp});
      }
      requestPaint();
    }
    window.addEventListener("pointermove", e => {
      if (drag?.id !== e.pointerId) return;
      if (drag.button === 0) for (const p of e.getCoalescedEvents?.() || []) sample(p);
      sample(e);
    }, true);
    window.addEventListener("pointerup", e => {
      if (drag?.id !== e.pointerId) return;
      sample(e);
      const {mark, button} = drag;
      drag = null;
      if (!mark) {
        if (button === 2) clear();
        return;
      }
      blockedClick = e.pointerId;
      timer = setTimeout(() => {
        if (prefersReducedMotion()) { clear(); return; }
        fadeStart = performance.now();
        requestPaint();
      }, prefs.hold*1000);
    }, true);
    window.addEventListener("contextmenu", e => {
      if (drag?.button === 2 || onSlide(e) ||
          (layer.isConnected && blockedClick != null && e.pointerId === blockedClick)) e.preventDefault();
    }, true);
    window.addEventListener("click", e => {
      if (blockedClick === null || !e.detail || (e.pointerId != null && e.pointerId !== blockedClick)) return;
      blockedClick = null;
      e.preventDefault();
      e.stopImmediatePropagation();
    }, true);
    for (const name of ["pointercancel","lostpointercapture"]) {
      window.addEventListener(name, e => { if (drag?.id === e.pointerId) clear(); }, true);
    }
    window.addEventListener("blur", clear);
    window.addEventListener("resize", () => { if (layer.isConnected) { clear(); fit(); } });
    document.addEventListener("visibilitychange", () => { if (document.hidden) clear(); });
    stage.addEventListener("slidechange", clear);
    stage.addEventListener("dad:step", e => { if (e.target.hasAttribute("data-deck-active")) clear(); });
    return {
      clear, disable,
      get drawing() { return !!drag; },
      get configuring() { return !panel.hidden; },
      closePanel() { setPanel(false); },
    };
  }

  function init() {
    const stage = getStage();
    if (!stage) return;

    const params = new URLSearchParams(location.search);
    const verifyAll = params.get("verify") === "all";
    const stepState = new WeakMap();
    let lastSlide = null;
    let lastMorphRects = new Map();
    let hudTimer = null;
    const neutralParallax = new WeakMap();
    function settleTransitions() {
      soloShutter?.kill();
      soloShutter = null;
      if (!G) return;
      for (const n of [
        flashLayer,
        ...shutter.children,
        ...stage.querySelectorAll("[data-morph],section.slide"),
      ]) {
        for (const tween of G.getTweensOf(n)) {
          if (tween.vars.data === "dad-transition") tween.progress(1).kill();
        }
      }
      shutter.style.removeProperty("visibility");
    }

    // 1. 工业风斜切双刃切页光闸 + 全屏冲击波闪光层
    const shutter = document.createElement("div");
    shutter.className = "dad-shutter export-hidden";
    shutter.setAttribute("data-html-deck-editor-ui", "");
    shutter.innerHTML = `
      <div class="dad-shutter-blade dad-shutter-blade--main"></div>
      <div class="dad-shutter-blade dad-shutter-blade--edge"></div>
    `;
    document.body.appendChild(shutter);

    const flashLayer = document.createElement("div");
    flashLayer.className = "dad-flash-layer export-hidden";
    flashLayer.setAttribute("data-html-deck-editor-ui", "");
    document.body.appendChild(flashLayer);

    // A single absolute clock owns the page cut, shared elements and target entrance.
    // Preview and playback call the same seek(). Only preview freezes ambient CSS/canvas.
    let preparing = false;
    let preview = null;
    let soloShutter = null;
    function addShutter(tl, direction) {
      const [blade, edge] = shutter.children;
      const from = { xPercent: -112 * direction, x: 0, skewX: -16 };
      const to = { xPercent: 118 * direction, x: 0, skewX: -16 };
      tl.fromTo(blade, from, { ...to, duration: 0.44, ease: "power3.inOut" }, 0).fromTo(
        edge,
        { ...from, xPercent: direction > 0 ? -200 : 330 },
        { ...to, xPercent: direction > 0 ? 330 : -200, duration: 0.42, ease: "power2.inOut" },
        0.03,
      );
    }
    function playShutter(direction = 1) {
      if (!G || verifyAll || isEditing() || studio?.active || prefersReducedMotion()) return;
      stopClip();
      settleTransitions();
      shutter.style.visibility = "visible";
      soloShutter = G.timeline({
        onComplete: () => {
          shutter.style.removeProperty("visibility");
          soloShutter = null;
        },
      });
      addShutter(soloShutter, direction);
    }

    function transitionClip(from, to, direction, rects, manual) {
      const stylePage = direction > 0 ? to : from;
      const requested = stylePage.dataset.transition || stage.dataset.transition || "shutter";
      let mode = ["none", "crossfade", "shutter"].includes(requested) ? requested : "shutter";
      const reduced = prefersReducedMotion();
      if (reduced) mode = "none";
      const tl = G.timeline({ paused: true, smoothChildTiming: false });
      const morphs = new Set(),
        restore = [],
        frozen = [];
      let entry,
        disposed = false,
        reason = null;
      function temp(el, props) {
        for (const [key, value] of Object.entries(props)) {
          const old = el.style.getPropertyValue(key),
            priority = el.style.getPropertyPriority(key);
          restore.push(() => el.style.setProperty(key, old, priority));
          el.style.setProperty(key, value);
        }
      }
      function frame(slide, t, step) {
        const n = Math.round(t * 60);
        slide.dispatchEvent(
          new CustomEvent("dad:frame", {
            bubbles: true,
            detail: {
              slideIndex: getSlides(stage).indexOf(slide),
              step,
              time: n / 60,
              frame: n,
              fps: 60,
            },
          }),
        );
      }
      function dispose() {
        if (disposed) return;
        disposed = true;
        try {
          entry?.dispose();
          tl.revert();
        } finally {
          for (const undo of restore.reverse()) undo();
          for (const { animation, initial, running } of frozen) {
            animation.currentTime = initial;
            if (running) animation.play();
          }
          if (manual) {
            stage.removeAttribute("data-dad-preview");
            preview = null;
            to.dispatchEvent(
              new CustomEvent("dad:frameend", {
                bubbles: true,
                detail: { slideIndex: getSlides(stage).indexOf(to), step: 0 },
              }),
            );
          }
        }
      }
      try {
        if (mode === "crossfade") {
          // Keep the lower, opaque layer solid. Fading both would expose the stage.
          temp(from, { visibility: "visible", opacity: "1", "pointer-events": "none", "z-index": "1" });
          const css = getComputedStyle(from);
          if (
            css.display === "none" ||
            css.visibility !== "visible" ||
            +css.opacity < 0.99 ||
            !from.getClientRects().length ||
            from.hasAttribute("data-no-hold")
          ) {
            restore
              .splice(0)
              .reverse()
              .forEach((undo) => undo());
            mode = "none";
            reason = "旧页无法保留，已切为直接换页";
          } else {
            from.setAttribute("data-dad-leaving", "");
            restore.push(() => from.removeAttribute("data-dad-leaving"));
            temp(to, { "z-index": "2" });
            tl.fromTo(to, { opacity: 0 }, { opacity: 1, duration: 0.48, ease: "sine.inOut", lazy: false }, 0);
          }
        }
        if (mode === "shutter") {
          addShutter(tl, direction);
          temp(shutter, { visibility: "visible" });
        }
        if (mode !== "none") {
          const scale = to.getBoundingClientRect().width / to.offsetWidth || 1;
          for (const el of to.querySelectorAll("[data-morph]")) {
            const old = rects.get(el.dataset.morph.trim());
            if (!old || el.closest("[data-step]:not([data-step-shown])")) continue;
            const r = el.getBoundingClientRect();
            if (!r.width || !r.height) continue;
            const x = (old.left + old.width / 2 - r.left - r.width / 2) / scale;
            const y = (old.top + old.height / 2 - r.top - r.height / 2) / scale;
            const sx = old.width / r.width,
              sy = old.height / r.height;
            if (Math.abs(x) < 1 && Math.abs(y) < 1 && Math.abs(sx - 1) < 0.01 && Math.abs(sy - 1) < 0.01)
              continue;
            morphs.add(el);
            tl.fromTo(
              el,
              { x, y, scaleX: sx, scaleY: sy, opacity: 0.72 },
              {
                x: 0,
                y: 0,
                scaleX: 1,
                scaleY: 1,
                opacity: 1,
                duration: 0.62,
                ease: EASE_SHARP,
                data: "dad-transition",
                lazy: false,
              },
              0,
            );
          }
        }
        if (!reduced) {
          // When going back to visible steps, setSlideSteps already restored their final progress.
          const replayEntry = direction > 0 || !stepState.get(to);
          entry = engine.makeClip(engine.entries(to, getStepGroups(to), 0), morphs, replayEntry ? to : undefined, 0);
        }
        if (manual) {
          for (const slide of [from, to]) {
            for (const animation of slide.getAnimations({ subtree: true })) {
              if (!(animation instanceof CSSAnimation)) continue;
              frozen.push({
                animation,
                initial: animation.currentTime,
                running: animation.playState === "running",
                slide,
              });
              animation.pause();
            }
          }
          if (mode === "crossfade") frame(from, 0, stepState.get(from) || 0);
        }
        const duration = Math.max(tl.duration(), entry?.duration || 0);
        function seek(seconds) {
          const t = Math.max(0, Math.min(duration, seconds));
          tl.time(t, true);
          entry?.seek(t);
          if (mode === "shutter") shutter.style.visibility = t < 0.45 ? "visible" : "hidden";
          if (manual) {
            for (const { animation, slide } of frozen) animation.currentTime = slide === to ? t * 1000 : 0;
            frame(to, t, 0);
          }
        }
        seek(0);
        return {
          duration,
          seek,
          dispose,
          transition: true,
          mode,
          requested,
          reason,
          morphs: morphs.size,
          effectDuration: tl.duration(),
          reduced,
        };
      } catch (error) {
        dispose();
        throw error;
      }
    }

    function seekTransition(from, to, progress) {
      const slides = getSlides(stage);
      if (!G || !engine || studio?.active || isEditing() || verifyAll)
        throw Error("转场需要在普通放映状态下定位");
      if (
        ![from, to].every((n) => Number.isInteger(n) && n >= 1 && n <= slides.length) ||
        from === to ||
        !Number.isFinite(progress) ||
        progress < 0 ||
        progress > 1
      )
        throw Error("无效的转场页码或进度");
      if (!preview || preview.from !== from || preview.to !== to) {
        stopClip();
        settleTransitions();
        preparing = true;
        stage.setAttribute("data-dad-preview", "");
        try {
          const a = slides[from - 1],
            b = slides[to - 1],
            forward = from < to;
          stage.goTo(from - 1);
          resetParallax(a);
          setSlideSteps(a, forward ? getStepGroups(a).length : 0, { instant: true });
          const rects = snapshotMorphRects(a);
          stage.goTo(to - 1);
          setSlideSteps(b, forward ? 0 : getStepGroups(b).length, { instant: true });
          const clip = transitionClip(a, b, forward ? 1 : -1, rects, true);
          preview = { from, to, clip };
          playing = { clip, step: 0, id: 0, start: performance.now() };
        } catch (e) {
          stage.removeAttribute("data-dad-preview");
          throw e;
        } finally {
          preparing = false;
          lastSlide = currentSlide();
        }
      }
      const { clip } = preview;
      const { mode, requested, reason, duration, effectDuration, morphs, reduced } = clip;
      const time = progress * (effectDuration || duration);
      clip.seek(time);
      return { from, to, progress, time, duration, effectDuration, mode, requested, reason, morphs, reduced };
    }
    function prepareNavigation() {
      stopClip();
      settleTransitions();
      resetParallax(currentSlide());
      lastMorphRects = snapshotMorphRects(currentSlide());
    }

    function triggerImpact({ shake = true, flashColor = "" } = {}) {
      if (!G || verifyAll || isEditing() || studio?.active || prefersReducedMotion()) return;
      if (flashColor) {
        flashLayer.style.background = `radial-gradient(circle at 50% 50%, ${flashColor}, transparent 75%)`;
      }
      G.fromTo(
        flashLayer,
        { opacity: 0.92, scale: 0.96 },
        { data: "dad-transition", opacity: 0, scale: 1.08, duration: 0.52, ease: "power3.out" },
      );
      if (shake) {
        const slide = currentSlide();
        if (slide) {
          G.fromTo(
            slide,
            { x: -7, y: 4 },
            {
              x: 0,
              y: 0,
              data: "dad-transition",
              duration: 0.34,
              ease: "elastic.out(1.6, 0.35)",
              clearProps: "transform",
            },
          );
        }
      }
    }

    // 2. 右下角极简放映 HUD 与 G 键总览面板
    const hud = document.createElement("div");
    hud.className = "dad-hud export-hidden";
    hud.setAttribute("data-html-deck-editor-ui", "");
    hud.innerHTML = `
      <span class="dad-step-pill" id="dadStepPill">点画面翻页</span>
      <button type="button" id="dadReplayBtn" title="重播本页动效 (P)">重播 P</button>
      <button type="button" id="dadOverviewBtn" title="幻灯片总览 (G)">总览 G</button>
      <button type="button" id="dadFullscreenBtn" title="全屏放映 (F)">全屏 F</button>
    `;
    const ink = mountInk(stage, hud, flashHud);
/* @author-only */
    hud.insertAdjacentHTML("beforeend", `
      <button type="button" id="dadMotionBtn" title="动效与帧批注 (M)">动效 M</button>
      <button type="button" id="dadEditBtn" title="可视化编辑 (E)">编辑 E</button>
    `);
/* @end-author */
    document.body.appendChild(hud);

    const overview = document.createElement("div");
    overview.className = "dad-overview export-hidden";
    overview.setAttribute("data-html-deck-editor-ui", "");
    overview.innerHTML = `
      <div class="dad-overview-head">
        <h2>幻灯片总览（点击跳转 · 按 G 或 Esc 关闭）</h2>
        <button type="button" class="dad-overview-close" id="dadOverviewClose">关闭</button>
      </div>
      <div class="dad-overview-grid" id="dadOverviewGrid"></div>
    `;
    document.body.appendChild(overview);

    const stepPill = hud.querySelector("#dadStepPill");
    const overviewGrid = overview.querySelector("#dadOverviewGrid");

    function flashHud() {
      if (isEditing() || verifyAll || studio?.active || ink.drawing) return;
      hud.setAttribute("data-visible", "true");
      if (hudTimer) clearTimeout(hudTimer);
      hudTimer = setTimeout(() => hud.removeAttribute("data-visible"), 2200);
    }

    function currentSlide() {
      const slides = getSlides(stage);
      return slides[stage.index] || slides[0] || null;
    }

    function updateStepIndicator(slide) {
      const groups = getStepGroups(slide);
      const shown = stepState.get(slide) ?? (verifyAll ? groups.length : 0);
      if (groups.length > 0) {
        stepPill.textContent = `步进 ${Math.min(shown, groups.length)}/${groups.length}`;
      } else {
        stepPill.textContent = "左键翻页";
      }
    }

    function resetParallax(slide) {
      if (!slide || !G) return;
      slide.querySelectorAll("[data-parallax]").forEach((el) => {
        G.killTweensOf(el, "x,y");
        if (!neutralParallax.has(el)) return;
        const transform = neutralParallax.get(el);
        if (transform) el.style.transform = transform;
        else el.style.removeProperty("transform");
        if (el._gsap) el._gsap.uncache = 1;
        neutralParallax.delete(el);
      });
    }

    function syncEditingState() {
      const wasEditing = stage.hasAttribute("data-presenter-editing");
      const editing = isEditing();
      if (editing) studio?.close();
      if (editing) stage.setAttribute("data-presenter-editing", "true");
      else stage.removeAttribute("data-presenter-editing");
      if (editing) {
        ink.disable();
        stopClip();
        settleTransitions();
        hud.removeAttribute("data-visible");
        overview.removeAttribute("data-open");
        getSlides(stage).forEach(slide=>{resetParallax(slide);window.DadCues?.clear(slide)});
      } else if (wasEditing && !studio?.active) {
        // History stores authored markup without the temporary step visibility.
        const slide = currentSlide();
        if (slide) setSlideSteps(slide, stepState.get(slide) || 0, { instant: true });
      }
    }

    function setSlideSteps(slide, count, { animateNewlyShown = false, instant = false } = {}) {
      if (!slide) return { current: 0, total: 0 };
      const groups = getStepGroups(slide);
      const prevShown = stepState.get(slide) ?? 0;
      const clamped = Math.max(0, Math.min(groups.length, count));
      stepState.set(slide, clamped);

      if (slide === currentSlide()) stopClip();
      groups.forEach((group, idx) => {
        for (const el of group.list) {
          if (idx < clamped) el.setAttribute("data-step-shown", "true");
          else el.removeAttribute("data-step-shown");
        }
      });
      if (!studio?.active && !isEditing() && (!animateNewlyShown || instant || prefersReducedMotion()))
        window.DadCues?.settle(slide,clamped);
      if (animateNewlyShown && clamped > prevShown) playClip(slide, clamped, instant);

      if (slide === currentSlide()) updateStepIndicator(slide);
      // 派发自定义步进事件，供本页 Canvas / 互动脚本联动大招特效
      slide.dispatchEvent(
        new CustomEvent("dad:step", {
          bubbles: true,
          detail: {
            slideIndex: getSlides(stage).indexOf(slide),
            step: clamped,
            totalSteps: groups.length,
            previousStep: prevShown,
            instant,
          },
        }),
      );
      return { current: clamped, total: groups.length };
    }

    function goNext() {
      const slide = currentSlide();
      if (!slide || studio?.active) return;
      const groups = getStepGroups(slide);
      const shown = stepState.get(slide) ?? 0;
      if (!verifyAll && shown < groups.length) {
        setSlideSteps(slide, shown + 1, { animateNewlyShown: true });
        flashHud();
        return;
      }
      if (stage.index < stage.length - 1) {
        prepareNavigation();
        stage.next();
      }
    }

    function goPrev() {
      const slide = currentSlide();
      if (!slide || studio?.active) return;
      const shown = stepState.get(slide) ?? 0;
      if (!verifyAll && shown > 0) {
        setSlideSteps(slide, shown - 1, { animateNewlyShown: false });
        flashHud();
        return;
      }
      if (stage.index > 0) {
        prepareNavigation();
        stage.prev();
      }
    }

    function replayCurrentSlide() {
      const slide = currentSlide();
      if (!slide || isEditing() || studio?.active) return;
      ink.clear();
      stopClip();
      const groups = getStepGroups(slide);
      if (groups.length) {
        setSlideSteps(slide, 0, { animateNewlyShown: false });
      } else {
        slide.dispatchEvent(new CustomEvent("dad:replay", { bubbles: true }));
      }
      resetParallax(slide);
      // Finished CSS entrances no longer have an Animation to seek.
      const entries = [...slide.querySelectorAll("[data-dad-entry]")].map(el => [el, el.dataset.dadEntry]);
      if (entries.length) {
        for (const [el] of entries) el.removeAttribute("data-dad-entry");
        void slide.offsetWidth;
        for (const [el, name] of entries) el.dataset.dadEntry = name;
      }
      playClip(slide, 0);
      if (groups.some(g=>g.list.length)) {
        replayTimer = setTimeout(
          () => {
            if (currentSlide() === slide && !isEditing() && !studio?.active)
              setSlideSteps(slide, 1, { animateNewlyShown: true });
          },
          Math.max(260, (playing?.clip.duration || 0) * 1000),
        );
      }
    }

    function toggleOverview(force) {
      if (isEditing() || studio?.active) return;
      const open = typeof force === "boolean" ? force : overview.getAttribute("data-open") !== "true";
      if (open) {
        ink.disable();
        const slides = getSlides(stage);
        overviewGrid.innerHTML = "";
        slides.forEach((s, idx) => {
          const title = (
            s.getAttribute("data-label") ||
            s.querySelector("h1, h2, h3, [data-title]")?.textContent ||
            `第 ${idx + 1} 页`
          )
            .trim()
            .slice(0, 44);
          const steps = getStepGroups(s).length;
          const card = document.createElement("button");
          card.type = "button";
          card.className = "dad-overview-card";
          if (idx === stage.index) card.setAttribute("data-current", "true");
          card.innerHTML = `
            <span class="dad-overview-num">SLIDE ${String(idx + 1).padStart(2, "0")}</span>
            <span class="dad-overview-title"></span>
            <span class="dad-overview-meta">${steps > 0 ? `含 ${steps} 段点击步进` : "整页展示"}</span>
          `;
          card.querySelector(".dad-overview-title").textContent = title;
          card.addEventListener("click", () => {
            overview.removeAttribute("data-open");
            prepareNavigation();
            stage.goTo(idx);
          });
          overviewGrid.appendChild(card);
        });
        overview.setAttribute("data-open", "true");
      } else {
        overview.removeAttribute("data-open");
      }
    }

    function toggleFullscreen() {
      if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen?.().catch(() => {});
      } else {
        document.exitFullscreen?.().catch(() => {});
      }
    }

    // 3. 2.5D 鼠标景深视差（60fps 硬件合成，仅影响当前页 [data-parallax] 层）
    window.addEventListener(
      "mousemove",
      (e) => {
        if (ink.drawing) return;
        flashHud();
        if (!G || verifyAll || isEditing() || studio?.active || prefersReducedMotion()) return;
        const slide = currentSlide();
        if (!slide || playing?.clip.transition) return;
        const nx = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
        const ny = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
        slide.querySelectorAll("[data-parallax]").forEach((el) => {
          if (playing && el.hasAttribute("data-fx")) return;
          if (!neutralParallax.has(el)) neutralParallax.set(el, el.style.transform);
          const depth = Number(el.getAttribute("data-parallax")) || 12;
          G.to(el, {
            x: nx * depth,
            y: ny * depth * 0.65,
            duration: 0.7,
            ease: "power2.out",
            overwrite: "auto",
          });
        });
      },
      { passive: true },
    );

    // 4. 监听切页：开场高能动效编排 + 跨页 Morph + 步进初始化
    stage.addEventListener("slidechange", (e) => {
      const nextSlide = e.detail?.slide || currentSlide();
      const prevIdx = e.detail?.previousIndex ?? -1;
      const nextIdx = e.detail?.index ?? stage.index;
      stopClip();
      if (preparing) return;
      if (lastSlide && lastSlide !== nextSlide) resetParallax(lastSlide);
      if (studio?.active || isEditing()) {
        lastSlide = nextSlide;
        lastMorphRects = new Map();
        return;
      }

      if (nextSlide) {
        const groups = getStepGroups(nextSlide);
        const goingBack = prevIdx > nextIdx && prevIdx >= 0;
        const initialSteps = verifyAll ? groups.length : goingBack ? groups.length : 0;
        setSlideSteps(nextSlide, initialSteps, { animateNewlyShown: false, instant: verifyAll || goingBack });
        if (lastSlide && lastSlide !== nextSlide && !verifyAll && engine && G) {
          const rects = lastMorphRects.size ? lastMorphRects : snapshotMorphRects(lastSlide);
          runClip(transitionClip(lastSlide, nextSlide, goingBack ? -1 : 1, rects, false), 0);
        } else playClip(nextSlide, 0, verifyAll);
        lastSlide = nextSlide;
      }
      lastMorphRects = new Map();
      flashHud();
    });

    // 5. 键盘快捷键（先步进后翻页 + P 重播本页 + F 全屏 + G 总览）
    window.addEventListener(
      "keydown",
      (e) => {
        if (ink.configuring && e.key === "Escape") {
          ink.closePanel();
          e.stopImmediatePropagation();
          return;
        }
        if (e.target.closest?.(".dad-ink-tool") && [" ", "Enter"].includes(e.key)) return;
        if (isEditing() || isTypingTarget(e.target) || studio?.active || e.isComposing) return;
/* @author-only */
        if (e.key.toLowerCase() === "m" && studio && !e.altKey && !e.ctrlKey && !e.metaKey && !e.repeat) {
          e.preventDefault();
          e.stopImmediatePropagation();
          studio.open();
          return;
        }
/* @end-author */
        if (e.metaKey || e.ctrlKey || e.altKey) return;

        if (overview.getAttribute("data-open") === "true") {
          if (e.key === "Escape" || e.key === "g" || e.key === "G") {
            e.preventDefault();
            e.stopImmediatePropagation();
            toggleOverview(false);
          }
          return;
        }

        if (e.key === "f" || e.key === "F") {
          e.preventDefault();
          e.stopImmediatePropagation();
          toggleFullscreen();
          return;
        }
        if (e.key === "g" || e.key === "G") {
          e.preventDefault();
          e.stopImmediatePropagation();
          toggleOverview();
          return;
        }
        if (e.key === "p" || e.key === "P") {
          e.preventDefault();
          e.stopImmediatePropagation();
          replayCurrentSlide();
          return;
        }

        if (
          e.key === "ArrowRight" ||
          e.key === "ArrowDown" ||
          e.key === "PageDown" ||
          e.key === " " ||
          e.key === "Spacebar" ||
          e.key === "Enter"
        ) {
          e.preventDefault();
          e.stopImmediatePropagation();
          goNext();
        } else if (e.key === "ArrowLeft" || e.key === "ArrowUp" || e.key === "PageUp") {
          e.preventDefault();
          e.stopImmediatePropagation();
          goPrev();
        }
      },
      true,
    );

    // 6. 鼠标点击画面翻页：左区 12% 后退，其余非交互区前进
    document.addEventListener("click", (e) => {
      if (isEditing() || studio?.active || overview.getAttribute("data-open") === "true") return;
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
      const sel = window.getSelection?.();
      if (sel && String(sel).trim().length > 0) return;

      if (isControl(e)) return;

      if (e.clientX <= window.innerWidth * 0.12) goPrev();
      else goNext();
    });

    hud.querySelector("#dadReplayBtn").addEventListener("click", () => replayCurrentSlide());
    hud.querySelector("#dadOverviewBtn").addEventListener("click", () => toggleOverview());
    hud.querySelector("#dadFullscreenBtn").addEventListener("click", () => toggleFullscreen());
/* @author-only */
    hud.querySelector("#dadEditBtn").addEventListener("click", () => {
      window.editor?.toggleEditMode?.();
      syncEditingState();
    });
/* @end-author */
    overview.querySelector("#dadOverviewClose").addEventListener("click", () => toggleOverview(false));

/* @author-only */
    stage.addEventListener("dad:editing", syncEditingState);
    const obs = new MutationObserver(syncEditingState);
    obs.observe(document.body, { attributes: true, attributeFilter: ["class"] });

/* @end-author */
    // 初始加载：所有页按初始态就位，首屏播开场电影编排
    const slides = getSlides(stage);
    slides.forEach((s, i) => {
      setSlideSteps(s, verifyAll ? getStepGroups(s).length : 0, { instant: true });
      if (i === stage.index) lastSlide = s;
    });
    syncEditingState();
    playClip(currentSlide(), 0, verifyAll);

/* @author-only */
    if (engine && G && window.DeckMotionStudio) {
      studio = window.DeckMotionStudio.mount({
        stage,
        getSlides: () => getSlides(stage),
        getStepGroups,
        currentSlide,
        isEditing,
        getStep: () => stepState.get(currentSlide()) || 0,
        enter: () => {
          ink.disable();
          const elapsed = playing ? (performance.now() - playing.start) / 1000 : null;
          stopClip();
          settleTransitions();
          resetParallax(currentSlide());
          hud.removeAttribute("data-visible");
          overview.removeAttribute("data-open");
          return elapsed;
        },
        setStep: (step) => setSlideSteps(currentSlide(), step, { instant: true }),
        leave: flashHud,
      });
      hud.querySelector("#dadMotionBtn").addEventListener("click", () => studio.open());
    } else hud.querySelector("#dadMotionBtn").remove();

    // Direct programmatic export, including during playback, must not serialize a mid-cut.
    if (window.editor?.buildExportHtml) {
      const build = window.editor.buildExportHtml.bind(window.editor);
      window.editor.buildExportHtml = (...args) => {
        if (playing?.clip.transition) stopClip();
        return build(...args);
      };
    }
/* @end-author */
    window.matchMedia?.("(prefers-reduced-motion: reduce)").addEventListener("change", () => {
      stopClip();
      settleTransitions();
      if(!studio?.active&&!isEditing())window.DadCues?.settle(currentSlide(),stepState.get(currentSlide())||0);
    });
    window.ClickPresenter = {
      version: "4.2.0",
      transition: {
        seek: seekTransition,
        finish() {
          if (playing?.clip.transition) stopClip();
        },
        get active() {
          return !!playing?.clip.transition;
        },
      },
      motion: studio,
      hasGsap: Boolean(G),
      next: goNext,
      prev: goPrev,
      replay: replayCurrentSlide,
      triggerImpact,
      playShutter,
      toggleOverview,
      toggleFullscreen,
      revealAll(slideIndex) {
        const list = getSlides(stage);
        if (typeof slideIndex === "number" && list[slideIndex]) {
          stopClip();
          return setSlideSteps(list[slideIndex], 999, { animateNewlyShown: false, instant: true });
        }
        list.forEach((s) => {
          stopClip();
          setSlideSteps(s, 999, { animateNewlyShown: false, instant: true });
        });
        return list.length;
      },
      resetSteps(slideIndex) {
        const list = getSlides(stage);
        const s = typeof slideIndex === "number" ? list[slideIndex] : currentSlide();
        return setSlideSteps(s, 0, { animateNewlyShown: false, instant: true });
      },
      getStats() {
        const list = getSlides(stage);
        return {
          totalSlides: list.length,
          currentIndex: stage.index,
          hasGsap: Boolean(G),
          slides: list.map((s, idx) => ({
            index: idx,
            label: s.getAttribute("data-label") || s.getAttribute("data-screen-label") || `Slide ${idx + 1}`,
            steps: getStepGroups(s).length,
            morphIds: Array.from(s.querySelectorAll("[data-morph]")).map((el) =>
              el.getAttribute("data-morph"),
            ),
          })),
        };
      },
    };
  }

  if (document.readyState === "loading") {
    window.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }
})();
