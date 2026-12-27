/* 分段动效面板。预览状态不写入正文，只有手动调整的参数进入 HTML。 */
(() => {
  const fps = 60;
  const { textPresets, effects, eases, limits, attrs, entries, makeClip, clamp, validate } =
    window.DeckMotion;
  const icon = (paths) =>
    '<svg viewBox="0 0 24 24" aria-hidden="true" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="' +
    paths +
    '"/></svg>';
  const playIcon = icon("M7 4L20 12L7 20Z"),
    pauseIcon = icon("M8 5V19M16 5V19");
  // Anchor registers the E shortcut on window during its DOMContentLoaded mount.
  // Keep that shortcut out of the preview dialog, including its keyup fallback.
  function shieldPreview(event) {
    if (event.key.toLowerCase() === "e" && document.querySelector("#dmGallery[open]")) {
      event.stopImmediatePropagation();
    }
  }
  window.addEventListener("keydown", shieldPreview, true);
  window.addEventListener("keyup", shieldPreview, true);
  function mount(host) {
    const { stage, getSlides, currentSlide, getStepGroups } = host;
    const root = document.createElement("div");
    root.id = "dadStudio";
    root.setAttribute("data-html-deck-editor-ui", "");
    root.setAttribute("role", "region");
    root.setAttribute("aria-label", "动效编辑");
    root.hidden = true;
    root.innerHTML = `
      <div class="dm-top">
        <strong>${icon("M3 7L9 3L15 7L9 11ZM9 11L15 7L21 11L15 15ZM3 15L9 11L15 15L9 19Z")} 动效</strong>
        <select id="dmPage" aria-label="页面"></select>
        <select id="dmStep" aria-label="步进"></select>
        <span id="dmDraft" role="status"></span>
        <button id="dmSave" title="保存 HTML (Ctrl+S)，另存副本 (Ctrl+Shift+S)">保存 HTML</button>
        <button id="dmPublish" title="导出单文件 HTML，保留放映与动效，移除编辑功能">导出成品</button>
        <button id="dmClose" title="退出动效 (M / Esc)" aria-label="退出动效">${icon("M6 6L18 18M18 6L6 18")}</button>
      </div>
      <div id="dmPick" aria-label="单击选中动效，拖拽框选批注"><div id="dmFocus"></div><div id="dmBox"></div></div>
      <aside class="dm-side">
        <div class="dm-section">
          <div class="dm-line"><b>动效参数</b><button id="dmUndo" title="撤销 (Ctrl+Z)">撤销</button><button id="dmRedo" title="重做 (Ctrl+Shift+Z / Ctrl+Y)">重做</button></div>
          <select id="dmTarget" aria-label="目标元素"></select>
          <details id="dmInventory" open><summary>本页动效 <span id="dmCount"></span></summary><div id="dmLayers"></div></details>
          <button id="dmLink">＋ 进度联动 <span>数字 · 图形 · 触发</span></button>
          <button id="dmAtlas" aria-expanded="false">＋ 动效图集 <span>对象震动 · 独立图层</span></button>
          <div id="dmInsert" hidden>
            <div id="dmGroup" hidden></div>
            <div id="dmSingle">
            <label>动作<select id="dmAction" aria-label="图集动作"></select></label>
            <label id="dmCopyRow" hidden>复制到<select id="dmCopyTo"></select></label>
            <div id="dmFields"></div>
            <button id="dmSonar" hidden>套用《深海声呐》参数 · 含回撤</button>
            <details id="dmFromAtlas"><summary>从工作台图集载入</summary>
              <textarea id="dmPayload" rows="2" placeholder="在图集点「复制到 M」，在此粘贴"></textarea>
              <button id="dmRead">载入参数</button>
            </details>
            </div>
            <div id="dmManage" hidden><button id="dmDuplicate">复制一份</button><button id="dmDelete">删除动作</button></div>
            <p id="dmAdvice" aria-live="polite"></p>
            <div class="dm-line"><button id="dmTry">试播</button><button id="dmCommit">应用</button><button id="dmBack">取消</button></div>
          </div>
          <button id="dmBrowse" aria-haspopup="dialog" hidden>
            ${icon("M3 7V4H16V7 M9.5 4V19 M6 19H13 M16 12L21 15L16 18Z")} 文字预设
            <span>预览 ${Object.keys(textPresets).length} 种效果</span>
          </button>
          <div id="dmParams">
            <label>效果<select id="dmFx"></select></label>
            <label>缓动<select id="dmEase"></select></label>
            <div id="dmSliders"></div>
          </div>
          <p id="dmHint"></p>
        </div>
        <div class="dm-section">
          <div class="dm-line"><b>帧批注</b><button id="dmClearBox">取消框选</button></div>
          <p id="dmMeta"></p>
          <textarea id="dmNote" maxlength="2000" rows="2" placeholder="例如，让标题晚 0.2 秒出现" aria-label="修改意见"></textarea>
          <div class="dm-line dm-actions"><button id="dmAdd">添加批注</button><button id="dmImport">应用 AI 修改</button></div>
          <div id="dmList"></div>
          <div class="dm-line dm-actions" id="dmDelivery"><button id="dmCopy">复制给 AI</button><button id="dmExport">导出批注</button></div>
          <div id="dmChanges" hidden>
            <textarea id="dmJson" rows="4" placeholder="粘贴 Agent 返回的参数 JSON" aria-label="粘贴参数修改"></textarea>
            <div class="dm-line dm-actions"><button id="dmApply">应用并重播</button><button id="dmCancel">取消</button></div>
          </div>
          <p id="dmStatus" aria-live="polite"></p>
        </div>
      </aside>
      <dialog id="dmGallery" aria-labelledby="dmGalleryTitle">
        <header><b id="dmGalleryTitle">文字动效预设</b><button id="dmDismiss" aria-label="关闭预览">${icon("M6 6L18 18M18 6L6 18")}</button></header>
        <div class="dm-gallery-body">
          <div id="dmChoices" aria-label="选择预设"></div>
          <div class="dm-preview">
            <div id="dmPreviewWindow">
              <div id="dmSample"></div>
              <div class="dm-preview-controls">
                <button id="dmPreviewToggle" aria-label="播放或暂停预设"></button>
                <input id="dmPreviewTime" type="range" min="0" step="1" aria-label="预设预览帧">
                <output id="dmPreviewSeconds"></output>
              </div>
            </div>
            <div class="dm-preset-title"><b id="dmPresetName"></b><code id="dmPresetKey"></code></div>
            <p id="dmPresetAbout"></p>
            <div class="dm-preset-actions">
              <button id="dmRepeat">${icon("M4 10A8 8 0 1 1 5 17M4 4V10H10")} 重播</button>
              <button id="dmUse">应用预设</button>
            </div>
          </div>
        </div>
      </dialog>
      <div class="dm-bar">
        <div class="dm-transport">
          <button id="dmReplay" title="从头重播 (P)" aria-label="重播">${icon("M4 10A8 8 0 1 1 5 17M4 4V10H10")}</button>
          <button id="dmPrev" title="上一帧 (←)" aria-label="上一帧">${icon("M5 5V19M18 5L8 12L18 19Z")}</button>
          <button id="dmPlay" title="播放或暂停 (空格)" aria-label="播放或暂停">${playIcon}</button>
          <button id="dmNext" title="下一帧 (→)" aria-label="下一帧">${icon("M19 5V19M6 5L16 12L6 19Z")}</button>
          <output id="dmTime"></output><span id="dmLength"></span>
          <span class="dm-fps">60 fps</span>
        </div>
        <div id="dmTrack">
          <div id="dmTicks"></div><div id="dmClip"></div><div id="dmMarks"></div><i id="dmCursor"></i>
          <input id="dmSeek" type="range" min="0" step="1" aria-label="当前帧">
        </div>
      </div>`;
    document.body.append(root);
    root.tabIndex = -1;
    const $ = (id) => root.querySelector("#dm" + id);
    const pick = $("Pick"),
      side = root.querySelector(".dm-side"),
      bar = root.querySelector(".dm-bar");
    let active = false,
      step = 0,
      selected = 0,
      items = [],
      clip = null,
      frame = 0,
      total = 1,
      player = 0,
      region = null;
    let cssAnimations = [],
      origin = null,
      impact = null;
    function syncHistory() {
      const editor = window.editor;
      $("Undo").disabled = !!draft || !editor || editor.controls.undo.disabled;
      $("Redo").disabled = !!draft || !editor || editor.controls.redo.disabled;
      $("Save").disabled = !editor || !!editor.savingHtml;
      const dirty = editor?.hasUnsavedChanges();
      $("Save").textContent = dirty ? "保存 HTML ·" : "保存 HTML";
      $("Draft").textContent = editor?.draftStorageWarning ? "草稿未保存，请保存 HTML" :
        editor?.savingHtml ? "正在保存…" : editor?.isRecoveredDraft() ? "已恢复本机草稿" : dirty ? "已存本机草稿" : "";
    }
    stage.addEventListener("dad:history", syncHistory);
    const storeKey = "dad.motion.v1:" + location.pathname + ":" + document.title;
    let notes = [];
    try {
      const saved = JSON.parse(localStorage.getItem(storeKey) || "[]");
      if (Array.isArray(saved)) notes = saved.filter((n) => n && typeof n.text === "string" && n.target);
    } catch {}
    const status = (msg) => {
      $("Status").textContent = msg;
    };
    const fill = (el, pairs, value) => {
      el.replaceChildren(...pairs.map(([v, s]) => new Option(s, String(v))));
      el.value = String(value);
    };
    const time = () => frame / fps;
    const labelStep = (n) => (n ? "第 " + n + " 步" : "开场");
    const target = () => items[selected];
    const size = () => ({ w: stage.designWidth || 1920, h: stage.designHeight || 1080 });
    const notify = (name, detail) =>
      currentSlide().dispatchEvent(new CustomEvent("dad:" + name, { bubbles: true, detail }));
    const patchKeys = Object.keys(attrs);
    const snapshot = (el) => Object.fromEntries(patchKeys.map((k) => [k, el.getAttribute(attrs[k])]));
    function restore(el, values) {
      for (const k of patchKeys) {
        if (values[k] === null) el.removeAttribute(attrs[k]);
        else el.setAttribute(attrs[k], values[k]);
      }
    }
    function describe(el, slide) {
      const path = [];
      for (let node = el; node && node !== slide; node = node.parentElement) {
        path.unshift(
          node.localName + ":nth-child(" + ([...node.parentElement.children].indexOf(node) + 1) + ")",
        );
      }
      return path.join(" > ");
    }
    function keyFor(el, slide) {
      return el.id ? "#" + CSS.escape(el.id) : describe(el, slide);
    }
    function ref() {
      const item = target();
      return {
        page: stage.index + 1,
        step,
        frame,
        fps,
        seconds: +time().toFixed(6),
        slide: currentSlide().dataset.label || "",
        selector: item?.selector || "",
        label: item?.label || "整页",
        settings: item ? { ...item.p } : null,
        allowedEffects: item?.allowed || [],
      };
    }
    // Keep working state outside the upper editor. Its clean HTML exporter is also used by E.
    if (window.editor?.cleanCloneForExport) {
      const clean = window.editor.cleanCloneForExport.bind(window.editor);
      window.editor.cleanCloneForExport = (clone, options) => {
        const copies=clone.querySelectorAll("deck-stage > section");
        host.getSlides().forEach((s,i)=>{if(copies[i])window.DadCues?.clean(s,copies[i])});
        clean(clone, options);
        const stageCopy = clone.querySelector("deck-stage");
        if (!stageCopy) return;
        for (const a of ["data-presenter-editing", "data-dad-preview"]) stageCopy.removeAttribute(a);
        stageCopy
          .querySelectorAll("[data-dad-leaving]")
          .forEach((el) => el.removeAttribute("data-dad-leaving"));
        stageCopy
          .querySelectorAll("[data-step-shown]")
          .forEach((el) => el.removeAttribute("data-step-shown"));
        stageCopy.querySelectorAll("[data-dad-draw-progress]").forEach((el) => {
          for (const prop of ["stroke-dasharray", "stroke-dashoffset", "stroke-miterlimit"])
            el.style.removeProperty(prop);
        });
      };
    }
    function cleanHTML() {
      cancelInsertion();
      if (!window.editor?.buildExportHtml) throw new Error("当前演示没有加载 HTML 编辑器");
      pause();
      const saved = frame;
      const show = active;
      if (show) release();
      try {
        return window.editor.buildExportHtml();
      } finally {
        if (show) build(saved, selected);
      }
    }
    async function save(publish = false, saveAs = false) {
      if (draft) {
        insertMessage("请先应用或取消当前试播，再保存或导出。");
        $("Draft").textContent = "请先应用或取消";
        return;
      }
      const editor = window.editor;
      if (!editor || editor.savingHtml) return;
      try {
        // The editor builds both the file and its checkpoint before the first
        // await. Restore the view immediately, even if the picker stays open.
        release();
        let pending;
        try {
          pending = publish ? editor.exportStandalone() : editor.exportHtml(saveAs);
        } finally {
          build(frame, selected);
        }
        const result = await pending;
        if (publish) return;
        syncHistory();
        if (result === "cancelled") $("Draft").textContent = "已取消保存";
        else if (result === "failed") $("Draft").textContent = "保存失败，修改已保留";
        else if (result === "downloaded") $("Draft").textContent = "已请求下载副本，未写回原稿";
        else if (result === "copy") $("Draft").textContent = "已另存副本，未写回原稿";
        else if (result === "written" && !editor.hasUnsavedChanges()) $("Draft").textContent = "已写入 HTML";
      } catch (e) {
        $("Draft").textContent = "保存失败";
        status(e.message);
      }
    }

    function layout() {
      if (!active) return;
      const compact = matchMedia("(max-width:760px)").matches;
      const top = root.querySelector(".dm-top").offsetHeight;
      stage.setEditorInsets({
        top: top + 8,
        right: compact ? 0 : side.offsetWidth + 12,
        bottom: bar.offsetHeight + (compact ? side.offsetHeight : 0) + 8,
      });
      const r = currentSlide().getBoundingClientRect();
      Object.assign(pick.style, {
        top: r.top + "px",
        left: r.left + "px",
        width: r.width + "px",
        height: r.height + "px",
      });
      drawSelection();
    }
    function place(el, box) {
      el.hidden = !box;
      if (!box) return;
      const { w, h } = size();
      Object.assign(el.style, {
        left: (100 * box.x) / w + "%",
        top: (100 * box.y) / h + "%",
        width: (100 * box.w) / w + "%",
        height: (100 * box.h) / h + "%",
      });
    }
    function bounds(el) {
      const rect = el.getBoundingClientRect(),
        s = pick.getBoundingClientRect(),
        { w, h } = size();
      return {
        x: Math.round(((rect.left - s.left) * w) / s.width),
        y: Math.round(((rect.top - s.top) * h) / s.height),
        w: Math.round((rect.width * w) / s.width),
        h: Math.round((rect.height * h) / s.height),
      };
    }
    function drawSelection() {
      const el = draft?.focus||target()?.el;
      place($("Focus"), !player && !region && el ? bounds(el) : null);
      place($("Box"), region);
      $("ClearBox").hidden = !region;
    }
    function seek(n) {
      if (!clip) return;
      frame = clamp(Math.round(n), 0, total);
      const t = time();
      clip.seek(t);
      draft?.curve?.playhead(t);
      for (const { animation } of cssAnimations) animation.currentTime = t * 1000;
      notify("frame", { slideIndex: stage.index, step, time: t, frame, fps });
      if (impact) {
        const x = Math.max(0, 1 - t / 0.52);
        const k = t >= 0.34 ? 0 : 1 - window.gsap.parseEase("elastic.out(1.6, 0.35)")(t / 0.34);
        const ratio = pick.clientWidth / size().w;
        pick.style.setProperty("--dm-impact", impact);
        pick.style.setProperty("--dm-amount", String(0.92 * x ** 4));
        currentSlide().style.translate = -7 * k + "px " + 4 * k + "px";
        pick.style.translate = -7 * k * ratio + "px " + 4 * k * ratio + "px";
      }
      $("Seek").value = frame;
      $("Time").textContent = t.toFixed(3) + " s";
      $("Length").textContent = "/ " + (total / fps).toFixed(3) + " s  ·  " + frame + " / " + total + " 帧";
      $("Cursor").style.left = (100 * frame) / total + "%";
      $("Meta").textContent =
        labelStep(step) +
        " · " +
        frame +
        " 帧" +
        (region
          ? " · 框选 " + region.w + " × " + region.h
          : " · " + (target()?.label.slice(0, 12) || "整页"));
      drawSelection();
    }
    function pause() {
      cancelAnimationFrame(player);
      player = 0;
      $("Play").innerHTML = playIcon;
      if (active && clip) drawSelection();
    }
    function play(restart = false) {
      pause();
      if (restart || frame === total) seek(0);
      const start = performance.now() - time() * 1000;
      $("Play").innerHTML = pauseIcon;
      function tick(now) {
        const f = Math.floor(((now - start) * fps) / 1000);
        if (f !== frame) seek(f);
        if (frame >= total) pause();
        else player = requestAnimationFrame(tick);
      }
      player = requestAnimationFrame(tick);
    }
    let originalTranslate = "";
    function release() {
      pause();
      clip?.dispose();
      // Playback settles at the final reading. An editor mutation must begin with authored values.
      window.DadCues?.clear(currentSlide());
      if (impact) {
        pick.style.removeProperty("--dm-impact");
        pick.style.removeProperty("--dm-amount");
        pick.style.removeProperty("translate");
        currentSlide().style.translate = originalTranslate;
        impact = null;
      }
      clip = null;
    }
    function restoreCSS() {
      for (const { animation, initial, running } of cssAnimations) {
        animation.currentTime = initial;
        if (running) animation.play();
      }
      cssAnimations = [];
    }
    function segment(page, number, at = null, index = null) {
      cancelInsertion();
      release();
      restoreCSS();
      const slides = getSlides();
      const dest = clamp(page, 1, slides.length);
      if (stage.index !== dest - 1) stage.goTo(dest - 1);
      const groups = getStepGroups(currentSlide());
      step = clamp(number, 0, groups.length);
      region = null;
      host.setStep(step);
      fill(
        $("Page"),
        slides.map((s, i) => [i + 1, i + 1 + " / " + slides.length + "  " + (s.dataset.label || "")]),
        dest,
      );
      fill(
        $("Step"),
        Array.from({ length: groups.length + 1 }, (_, i) => [i, labelStep(i)]),
        step,
      );
      cssAnimations = currentSlide()
        .getAnimations({ subtree: true })
        .filter((a) => a instanceof CSSAnimation)
        .map((animation) => {
          const state = {
            animation,
            initial: animation.currentTime,
            running: animation.playState === "running",
          };
          animation.pause();
          return state;
        });
      layout();
      build(at, index);
      status("");
    }
    // Selection includes static objects. Playback continues to use declared entries only.
    function selectable(slide,groups,part) {
      const list=entries(slide,groups,part);
      const existing=new Set(list.map(i=>i.el)), roots=groups[part-1]?.list||[];
      for(const el of slide.querySelectorAll("h1,h2,h3,h4,h5,h6,p,li,span,b,strong,em,small,div,figure,img,video,canvas,svg,article,blockquote,figcaption,[data-dad-shake],[data-dad-progress],[data-dad-bind]")){
        if(existing.has(el)||el.closest("[hidden],[data-dad-transient],[data-html-deck-editor-ui],button,a,input,textarea,select")||
           el.parentElement.closest("svg"))continue;
        const owner=el.closest("[data-step]");
        if(owner&&!roots.includes(owner))continue;
        if(part&&!owner&&!el.hasAttribute("data-dad-scene")&&!el.hasAttribute("data-dad-shake"))continue;
        if(el.closest("[data-fx]") && Object.hasOwn(textPresets,el.closest("[data-fx]").dataset.fx))continue;
        const text=el.textContent.trim().replace(/\s+/g," ");
        const label=el.getAttribute("aria-label")||el.alt||text.slice(0,40)||el.id||el.classList[0]||el.localName;
        list.push({el,label,def:0,p:{fx:"",delay:0},idle:true});
      }
      return list;
    }
    function build(at = frame, index = selected) {
      release();
      const slide = currentSlide();
      items = selectable(slide, getStepGroups(slide), step);
      items.forEach((i) => {
        i.selector = keyFor(i.el, slide);
        const text = i.el.textContent.trim();
        const hasChildEffect = i.el.querySelector("[data-step], [data-fx]");
        // Read before creating any transient SplitText wrappers or decoded glyphs.
        i.text = text.replace(/\s+/g, " ");
        i.canTypeset =
          !!text &&
          !window.DeckMotion.conflictsWithNumber(i.el,"split") &&
          !hasChildEffect &&
          !(i.el instanceof SVGElement) &&
          !i.el.querySelector(
            "svg, img, canvas, video, audio, input, textarea, button, [contenteditable=true]",
          );
        i.allowed = Object.keys(effects).filter((fx) => {
          if (window.DeckMotion.conflictsWithNumber(i.el,fx)) return false;
          if (fx === i.p.fx) return true;
          if (Object.hasOwn(textPresets, fx)) return i.canTypeset;
          if (fx === "count") return /\d/.test(text) && !hasChildEffect;
          if (fx === "draw") return !!(i.el instanceof SVGElement || i.el.querySelector("svg"));
          return true;
        });
      });
      if (index === null) index = items.findIndex((i) => i.el.matches("h1,h2,h3,[data-title]"));
      if (index instanceof Element) index = items.findIndex(i=>i.el===index);
      selected = clamp(index, 0, Math.max(0, items.length - 1));
      fill(
        $("Target"),
        items.length ? items.map((it, i) => [i, (it.idle ? (it.el.hasAttribute("data-dad-shake")?"震动 · ":it.el.hasAttribute("data-dad-scene")?"图层 · ":"静态 · ") : i + 1 + "   ") + it.label]) : [[0, "整页"]],
        selected,
      );
      clip = makeClip(items.filter(it=>!it.idle), undefined, slide, step);
      originalTranslate = slide.style.translate;
      const timing = { step, slideIndex: stage.index, duration: clip.duration };
      notify("duration", timing);
      if (timing.flashColor && !matchMedia("(prefers-reduced-motion: reduce)").matches)
        impact = timing.flashColor;
      total = Math.max(1, Math.ceil((timing.duration || 1) * fps - 1e-7));
      $("Seek").max = total;
      refreshControls();
      seek(at === null ? total : at);
    }
    function refreshControls() {
      const item = target();
      $("Target").disabled = !!draft || !item;
      $("Params").hidden = !item;
      $("Browse").hidden = !item?.canTypeset;
      $("Params").classList.toggle("dm-static",!!item?.idle);
      $("Atlas").hidden = !window.DadCues?.names || !window.DadComponents;
      $("Link").hidden = !window.DadLinks||!window.DadCues?.decode;
      if (!draft) inventory();
      syncHistory();
      $("Hint").textContent = item
        ? item.idle ? "当前无入场效果。选择效果才会改变放映。" : "单击画面选中本段元素，拖拽框选区域。"
        : "本段没有可调元素。可以框选画面留批注。";
      $("Clip").hidden = !item || !!item.idle;
      if (item) {
        const { p } = item;
        fill(
          $("Fx"),
          [...(item.idle?[["","选择入场效果…"]]:[]),...item.allowed.map((k) => [k, effects[k][0]])],
          p.fx,
        );
        if(!item.idle) {
          fill($("Ease"), Object.entries(eases), p.ease);
          for (const key of Object.keys(limits)) {
            const group = $(key);
            group.hidden = ["distance", "blur"].includes(key) && !effects[p.fx][key === "distance" ? 3 : 4];
            for (const input of group.querySelectorAll("input")) input.value = p[key];
          }
          const start = (p.delay * fps) / total;
          $("Clip").style.left = start * 100 + "%";
          $("Clip").style.width = Math.min(1 - start, (p.duration * fps) / total) * 100 + "%";
        }
      }
      const ticks = $("Ticks");
      ticks.replaceChildren();
      for (let i = 0; i <= 5; i++) {
        const mark = document.createElement("span");
        mark.textContent = ((total * i) / 5 / fps).toFixed(2);
        ticks.append(mark);
      }
      drawMarks();
    }
    function change(patch) {
      const it = target();
      if (!it) throw new Error("这段没有可修改的元素");
      validate(patch);
      const fx = patch.fx || it.p.fx;
      if (!it.allowed.includes(fx)) throw new Error("所选元素不支持这个效果");
      if (("distance" in patch && !effects[fx][3]) || ("blur" in patch && !effects[fx][4]))
        throw new Error("当前效果不支持这项位移或模糊设置");
      const el = it.el;
      if(it.idle&&!patch.fx) throw Error("请先选择入场效果");
      const before = snapshot(el);
      release();
      if (patch.fx && patch.fx !== it.p.fx) {
        for (const k of ["distance", "blur", "ease", "duration"]) el.removeAttribute(attrs[k]);
      }
      for (const [k, v] of Object.entries(patch)) el.setAttribute(attrs[k], v);
      let record;
      try {
        record = captureChange(el);
        build(frame,el);
      } catch (e) {
        restore(el, before);
        build();
        throw e;
      }
      commitChange(record);
      status("调整已生效，保存 HTML 后可在其他设备放映。");
    }

    // Capture authored DOM between release and build, but only commit after
    // the new clip has been validated. One gesture or group is one edit.
    function captureChange(el) {
      if (!window.editor?.storeSnapshot) throw Error("请加载配套的 HTML 编辑器后再修改动效");
      const slide = currentSlide();
      const data = window.editor.serialize();
      data.currentSlide = stage.index;
      const selector = el && el !== slide && slide.contains(el) ? keyFor(el, slide) : "";
      return { data, motion: { step: draft?.startStep ?? step, frame: draft?.frame ?? frame, selector } };
    }

    function commitChange({ data, motion }) {
      window.editor.storeSnapshot(data, false, true, motion);
      syncHistory();
    }

    function moveHistory(direction) {
      if (draft || $(direction).disabled) return;
      release();
      restoreCSS();
      const editor = window.editor;
      const action = direction === "Undo" ? editor.undo() : editor.redo();
      const focus = action?.motion;
      const el = focus?.selector ? currentSlide().querySelector(focus.selector) : null;
      segment(stage.index + 1, focus?.step ?? step, focus?.frame ?? frame, el);
      status(direction === "Undo" ? "已撤销" : "已重做");
    }

    function drawMarks() {
      const marks = $("Marks");
      marks.replaceChildren();
      for (const note of notes) {
        if (note.target.page !== stage.index + 1 || note.target.step !== step) continue;
        const tick = document.createElement("i");
        tick.style.left = 100 * clamp(note.target.frame / total, 0, 1) + "%";
        marks.append(tick);
      }
    }
    function drawNotes() {
      const list = $("List");
      list.replaceChildren();
      $("Delivery").hidden = !notes.length;
      for (const note of notes) {
        const row = document.createElement("div");
        row.className = "dm-line";
        const jump = document.createElement("button"),
          remove = document.createElement("button");
        const t = note.target;
        jump.textContent = t.page + " 页 · " + labelStep(t.step) + " · " + t.frame + " 帧  " + note.text;
        jump.title = note.text;
        jump.onclick = () => safe(() => locate(t, note.region));
        remove.innerHTML = icon("M7 7L17 17M17 7L7 17");
        remove.title = "删除批注";
        remove.onclick = () => {
          notes = notes.filter((n) => n !== note);
          saveNotes();
        };
        row.append(jump, remove);
        list.append(row);
      }
      drawMarks();
    }
    function saveNotes() {
      drawNotes();
      try {
        localStorage.setItem(storeKey, JSON.stringify(notes));
        status("批注已保存在本机，可复制给 Agent。");
      } catch {
        status("浏览器无法保存批注，请先导出。");
      }
    }
    function addNote() {
      pause();
      const text = $("Note").value.trim();
      if (!text) {
        status("请写下希望调整的地方");
        $("Note").focus();
        return;
      }
      const note = {
        id: Date.now().toString(36),
        text,
        target: ref(),
        region: region || null,
        elementBounds: target() ? bounds(target().el) : null,
      };
      notes.push(note);
      $("Note").value = "";
      saveNotes();
      return note;
    }
    function handoff() {
      return {
        format: "dad.motion.notes/1",
        deck: document.title,
        source:
          location.protocol === "file:"
            ? decodeURI(location.pathname).replace(/^\/([a-z]:\/)/i, "$1")
            : location.pathname,
        canvas: size(),
        notes,
        limits,
        eases: Object.keys(eases),
        effects: Object.keys(effects),
        textPresets: Object.fromEntries(Object.entries(textPresets).map(([id, p]) => [id, p[0]])),
        instruction:
          '仅处理批注所指的动效。用 python scripts/verify_deck.py <演示目录> --cue <批注文件> --out <临时目录> 还原最后一条批注（可加 --note-id）。按需返回一条 JSON，格式为 {"id":"对应批注 id","changes":{"delay":0.25}}。支持 duration / delay 秒、distance / blur 像素、ease 和 fx。涉及布局或自定义绘制时局部改源文件并重新验收，不要重写整份演示。',
      };
    }
    function locate(t, box) {
      if (
        !Number.isInteger(t.page) ||
        !Number.isInteger(t.step) ||
        t.page < 1 ||
        t.page > getSlides().length ||
        t.step < 0
      )
        throw new Error("页面或步进无效");
      const slide = getSlides()[t.page - 1],
        groups = getStepGroups(slide);
      if (t.step > groups.length || (t.slide && slide.dataset.label !== t.slide))
        throw new Error("原页面或步进已改变，请重新批注");
      const candidates = selectable(slide, groups, t.step);
      const index = candidates.findIndex((i) => keyFor(i.el, slide) === t.selector);
      if (t.selector && index < 0) throw new Error("找不到原批注元素，请重新选择");
      const f = t.fps ? Math.round((t.frame * fps) / t.fps) : t.frame;
      if (!Number.isFinite(f)) throw new Error("帧位置无效");
      segment(t.page, t.step, f, index);
      region = box || null;
      seek(f);
    }
    function apply(input) {
      const patch = typeof input === "string" ? JSON.parse(input) : input;
      const note = notes.find((n) => n.id === patch?.id);
      if (!note || !note.target.selector) throw new Error("请使用当前演示中指向具体元素的批注 ID");
      validate(patch.changes);
      locate(note.target, note.region);
      const it = target();
      if (it.label !== note.target.label || JSON.stringify(it.p) !== JSON.stringify(note.target.settings))
        throw new Error("目标或参数已改变，未覆盖现有调整。请重新批注。");
      change(patch.changes);
      $("Changes").hidden = true;
      $("Json").value = "";
      status("已应用至 " + it.label.slice(0, 16) + "，可撤销。");
      play(true);
    }
    function safe(action) {
      try {
        return action();
      } catch (e) {
        status(e instanceof SyntaxError ? "请粘贴有效的 JSON 对象" : e.message);
      }
    }
    function open() {
      if (active || host.isEditing()) return;
      const elapsed = host.enter();
      active = true;
      stage.setAttribute("data-dad-preview", "");
      root.hidden = false;
      drawNotes();
      segment(stage.index + 1, host.getStep(), elapsed === null ? null : Math.round(elapsed * fps));
      root.querySelector(".dm-side").scrollTop = 0;
      root.focus({ preventScroll: true });
    }
    function close() {
      if (!active) return;
      cancelInsertion();
      dismissGallery();
      release();
      restoreCSS();
      notify("frameend", { step, slideIndex: stage.index });
      active = false;
      root.hidden = true;
      stage.removeAttribute("data-dad-preview");
      stage.setEditorInsets({});
      host.setStep(step);
      host.leave();
    }
    function focusItem(index) {
      if(!$("Insert").hidden)cancelInsertion();
      selected = index;
      region = null;
      $("Target").value = index;
      refreshControls();
      seek(frame);
    }
    const coord = (e) => {
      const { w, h } = size(),
        r = pick.getBoundingClientRect();
      return {
        x: Math.round(w * clamp((e.clientX - r.left) / r.width, 0, 1)),
        y: Math.round(h * clamp((e.clientY - r.top) / r.height, 0, 1)),
      };
    };
    const area = (a, b) => ({
      x: Math.min(a.x, b.x),
      y: Math.min(a.y, b.y),
      w: Math.abs(a.x - b.x),
      h: Math.abs(a.y - b.y),
    });
    pick.onpointerdown = (e) => {
      if (e.button !== 0) return;
      pause();
      pick.setPointerCapture(e.pointerId);
      origin = coord(e);
    };
    pick.onpointermove = (e) => {
      if (!origin) return;
      if (draft) return;
      const box = area(origin, coord(e));
      if (box.w > 6 && box.h > 6) {
        region = box;
        drawSelection();
      }
    };
    pick.onpointercancel = () => {
      origin = null;
    };
    pick.onpointerup = (e) => {
      if (!origin) return;
      const pt = coord(e),
        box = area(origin, pt);
      origin = null;
      if(draft?.group){draft.group.pick(pt,bounds);return}
      if(!$("Insert").hidden){placeInsertion(pt);return}
      const drag = box.w > 6 && box.h > 6;
      const candidates = items
        .map((item, i) => {
          const r = bounds(item.el);
          const x = drag ? box.x + box.w / 2 : pt.x,
            y = drag ? box.y + box.h / 2 : pt.y;
          const intersects = x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
          // A transparent HUD can cover the entire moving image without painting at this point.
          // Leave its explicit selection in the list, but pick the visible subject through empty space.
          const el=item.el, canvas=el.matches("canvas[data-dad-scene]");
          const full=r.w>=size().w*.90&&r.h>=size().h*.90;
          const group=item.idle&&full&&el.children.length&&!el.matches("svg,[data-dad-shake],[data-dad-bind]")&&
            ![...el.childNodes].some(n=>n.nodeType===3&&n.textContent.trim())&&
            getComputedStyle(el).backgroundImage==="none"&&getComputedStyle(el).backgroundColor==="rgba(0, 0, 0, 0)";
          const rank=group||canvas?2:full&&el.matches("[data-dad-shake]")?0:1;
          return {i,intersects:intersects&&r.w>0&&r.h>0,area:r.w*r.h,rank,full};
        })
        .filter((c) => c.intersects)
        .sort((a,b)=>Number(a.full)-Number(b.full)||a.rank-b.rank||a.area-b.area);
      if (candidates.length) focusItem(candidates[0].i);
      region = drag ? box : null;
      seek(frame);
      if (drag) $("Note").focus();
    };
    // The atlas uses the same validated options as the CLI. Never import markup or scripts.
    let draft=null;
    const kit=window.DadComponents, cues=window.DadCues;
    const atlasLabel=$("Atlas").innerHTML;
    const insertMessage=msg=>$("Advice").textContent=msg;
    const names={x:"横向 X",y:"纵向 Y",scale:"大小",speed:"速度",delay:"延迟 s",duration:"时长 s",
      rotation:"旋转 °",hz:"频率 Hz",strength:"位移 px",zoom:"倍率",flash:"闪光",color:"主色",
      accent:"点缀",text:"标题",horizon:"水面",opacity:"透明度",count:"数量",radius:"半径",angle:"角度",wind:"风向",width:"宽度",height:"高度",decay:"衰减",seed:"种子"};
    const shakeLimits={strength:[0,100],hz:[.1,28],rotation:[0,12],zoom:[1,2.5],duration:[.05,30],flash:[0,1],decay:[.1,8]};
    function insertAction(fn) {
      try{fn()}catch(e){insertMessage(e instanceof SyntaxError?"请从工作台动效图集复制参数，再粘贴到此处。":e.message)}
    }
    function objectName(el){
      if(el===currentSlide())return "整页";
      return (el.getAttribute("aria-label")||el.alt||el.id||el.classList[0]||el.textContent.trim()||el.localName).slice(0,24);
    }
    function inventory(){
      const list=$("Layers"),slide=currentSlide();
      list.replaceChildren();
      if(!kit||!cues?.decode){$("Inventory").hidden=true;return}
      function row(kind,label,detail,fn){
        const button=document.createElement("button"),hint=document.createElement("span");
        button.dataset.kind=kind;
        button.textContent=label;
        hint.textContent=detail;
        button.append(hint);
        button.title=label+" · "+detail;
        button.onclick=()=>safe(fn);
        list.append(button);
      }
      for(const el of [slide,...slide.querySelectorAll("[data-dad-shake],[data-dad-progress],canvas")]){
        const d=el.dataset;
        try{
          if("dadProgress" in d&&window.DadLinks){
            const p=cues.decode("dadProgress",d.dadProgress);
            row("group","进度 · "+objectName(el),p.mode==="steps"?"点击推进":"连续",()=>openGroup(el));
          }
          if("dadShake" in d){
            const p=cues.decode("dadShake",d.dadShake);
            row("shake",cues.names[p.type||"impact"]+" · "+objectName(el),p.at==null?labelStep(p.step||0):p.at+"% 触发",()=>openLayer(el));
          }
          if("dadScene" in d){
            const source=JSON.parse(d.dadScene);
            const layers=Array.isArray(source)?source:[source];
            layers.forEach((v,index)=>{
              const p=kit.options(v);
              row("scene",kit.catalog[p.id].name+" "+String(index+1).padStart(2,"0"),p.delay.toFixed(2)+" s · "+labelStep(p.step),()=>openLayer(el,index));
            });
          }else if(el.localName==="canvas"){
            row("custom",el.parentElement.getAttribute("aria-label")||"自定义画布","自绘 · 批注",()=>{
              const i=items.findIndex(a=>a.el===el);
              if(i>=0)focusItem(i);
              status("手绘脚本保留原样，可回拖、框选并批注。");
            });
          }
        }catch(e){row("error",objectName(el),"声明有误",()=>status(e.message))}
      }
      const groups=getStepGroups(slide);
      const parts=new Set([0,...groups.flatMap((group,i)=>group.list.length?[i+1]:[])]);
      for(const part of parts){
        const effectsHere=part===step?items:entries(slide,groups,part);
        effectsHere.forEach((it,i)=>{
          if(!it.idle)row("fx",it.label.slice(0,20),effects[it.p.fx][0]+" · "+labelStep(part),()=>{
            if(part!==step)segment(stage.index+1,part,null,it.el);
            else focusItem(i);
          });
        });
      }
      $("Count").textContent=list.children.length;
      $("Inventory").hidden=!list.children.length;
    }
    function openLayer(el,index){
      const scene=index!==undefined;
      const raw=scene?JSON.parse(el.dataset.dadScene):cues.decode("dadShake",el.dataset.dadShake);
      const rows=scene?(Array.isArray(raw)?raw:[raw]):null;
      const p=scene?kit.options(rows[index]):raw;
      const id=scene?p.id:p.type||"impact";
      const owner=el.closest("[data-dad-progress]");
      let part=p.step||0;
      if(!scene&&p.at!=null&&owner){
        const config=cues.decode("dadProgress",owner.dataset.dadProgress);
        part=window.DadLinks?.timing(config,p)?.step??step;
      }
      segment(stage.index+1,part,part===step?frame:null,el);
      beginInsertion(el);
      Object.assign(draft,{existing:true,scene,rows,index,source:raw,at:p.at,part:p.step??0,
        origin:el.getAttribute(scene?"data-dad-scene":"data-dad-shake")});
      draft.fixed=el!==currentSlide();
      fillActions(scene?"scene":"shake");
      chooseAction(id,p);
    }
    function beginInsertion(el){
      region=null;
      pause();
      draft={target:el,frame,fixed:true,startStep:step};
      $("Insert").hidden=false;
      syncHistory();
      $("Single").hidden=false;
      $("Manage").hidden=true;
      $("CopyRow").hidden=true;
      $("Group").hidden=true;
      $("Target").disabled=true;
      $("Target").hidden=true;
      $("Atlas").textContent="‹ 返回本页动效";
      $("Atlas").setAttribute("aria-expanded","true");
      side.classList.add("dm-inserting");
      side.scrollTop=0;
    }
    function fillActions(kind){
      $("Action").replaceChildren();
      for(const [group,name,table] of [["shake","对象震动",cues.names],["scene","独立图层",kit.catalog]]){
        if(kind&&kind!==group)continue;
        const g=document.createElement("optgroup");g.label=name;
        for(const [id,r] of Object.entries(table))g.append(new Option(r.name||r,id));
        $("Action").append(g);
      }
    }
    function rebind(){stage.dispatchEvent(new CustomEvent("dad:scenes"))}
    function rebuildPart(part,at,el) {
      const groups=getStepGroups(currentSlide());
      step=clamp(part,0,groups.length);
      host.setStep(step);
      fill($("Step"),Array.from({length:groups.length+1},(_,i)=>[i,labelStep(i)]),step);
      build(at,el);
    }
    function retainChange(message, record){
      draft.revert=null;
      cancelInsertion();
      commitChange(record);
      $("Hint").textContent=message;
    }
    function mutateScene(el,action,value) {
      const old=el.getAttribute("data-dad-scene");
      if(old!==draft.origin)throw Error("画布已改变，请重新选择。");
      const rows=draft.rows.slice(),idx=draft.index;
      if(value){
        // Keep the authored declaration compact when just one field was changed.
        const raw=rows[idx],base=kit.options({id:value.id});
        value=Object.fromEntries(Object.entries(value).filter(([k,v])=>k==="id"||v!==base[k]||Object.hasOwn(raw,k)));
      }
      if(action==="delete")rows.splice(idx,1);
      else if(action==="duplicate")rows.splice(idx+1,0,value);
      else rows[idx]=value;
      const parent=el.parentNode,next=el.nextSibling;
      draft.revert=()=>{
        if(!el.isConnected)parent.insertBefore(el,next?.parentNode===parent?next:null);
        el.setAttribute("data-dad-scene",old);
        rebind();
      };
      if(!rows.length)el.remove();
      else el.dataset.dadScene=JSON.stringify(Array.isArray(draft.source)||rows.length!==1?rows:rows[0]);
      rebind();
    }
    function openGroup(driver){
      if(!window.DadLinks)return;
      const el=target()?.el||currentSlide();
      beginInsertion(el);
      $("Single").hidden=true;$("Group").hidden=false;
      $("Commit").textContent="应用联动";
      try{
        release();
        draft.group=window.DadLinks.create($("Group"),currentSlide(),driver,el,{
          cancelPreview, hint:insertMessage, name:objectName,
          focus:node=>{draft.focus=node;drawSelection()},
          tryPart:part=>insertAction(()=>stageGroup(false,part))
        });
        build(draft.frame,el);
      }catch(e){cancelInsertion();build(frame,el);throw e}
    }
    function stageGroup(commit,part) {
      cancelPreview();
      const plan=draft.group.plan();
      let record;
      release();
      try{
        draft.revert=plan.apply();
        rebind();
        const revert=draft.revert;
        draft.revert=()=>{revert();rebind()};
        if(commit) record=captureChange(draft.target);
        rebuildPart(part??plan.part,0,draft.target);
        play(true);
      }catch(e){if(draft.revert)cancelPreview();else build(frame,draft.target);throw e}
      if(commit)retainChange("联动已更新，可一次撤销整组修改。", record);
      else insertMessage("正在试播 · "+labelStep(step)+"。可回拖，或切换预览段。");
    }

    function cancelPreview(){
      if(!draft?.revert)return;
      release();
      draft.revert();
      draft.revert=null;
      rebuildPart(draft.startStep,draft.frame,draft.target);
    }
    function cancelInsertion(){
      if(!draft)return;
      cancelPreview();
      draft=null;
      $("Group").replaceChildren();
      $("Insert").hidden=true;
      syncHistory();
      inventory();
      $("Target").disabled=!target();
      $("Target").hidden=false;
      $("Atlas").innerHTML=atlasLabel;
      $("Atlas").setAttribute("aria-expanded","false");
      side.classList.remove("dm-inserting");
      $("Payload").value="";
      $("FromAtlas").open=false;
      drawSelection();
    }
    function chooseAction(id,raw={}) {
      const shake=Object.hasOwn(cues.names,id);
      if(draft.existing&&draft.scene===shake)throw Error("请使用同类动效替换，其他类型请新增。");
      const params=shake?cues.shake(cues.decode("dadShake",{...raw,type:id})):kit.options({...raw,id});
      cancelPreview();
      Object.assign(draft,{params,shake,curve:null});
      $("Action").value=id;
      $("Delete").textContent="删除动作";
      $("Sonar").hidden=id!=="charge";
      const box=$("Fields");
      box.replaceChildren();
      function field(label,node){
        const row=document.createElement("label");row.append(label,node);box.append(row);
      }
      if(shake){
        const scope=document.createElement("select");
        scope.id="dmScope";scope.disabled=!!draft.existing;
        const opts=draft.target?[["one","选中对象"]]:[];
        opts.push(["all","整个页面"]);
        fill(scope,opts,draft.target&&draft.fixed?"one":"all");
        scope.onchange=()=>{cancelPreview();draft.fixed=scope.value==="one";describeAction()};
        field("作用范围",scope);
        if(draft.existing&&draft.at!=null){
          const at=document.createElement("input");
          Object.assign(at,{id:"dmAt",type:"number",min:0,max:100,step:"any",value:draft.at,required:true,disabled:!!draft.copying});
          window.DadControls?.scrub(at,"at");
          at.oninput=()=>{cancelPreview();draft.at=at.valueAsNumber;draft.curve?.refresh();describeAction()};
          field("触发 %",at);
        }
        const direction=document.createElement("select");
        fill(direction,[["multi","双轴"],["horizontal","横向"],["vertical","纵向"],["diagonal","斜向"]],params.direction);
        direction.onchange=()=>{cancelPreview();params.direction=direction.value;draft.curve?.refresh()};
        field("方向",direction);
        if(window.DadControls){
          const chart=document.createElement("div");
          chart.id="dmCurve";
          chart.setAttribute("dark","");
          box.append(chart);
          const start=()=>{
            const driver=draft.target?.closest("[data-dad-progress]");
            if(draft.at!=null&&driver&&window.DadLinks){
              const g=cues.decode("dadProgress",driver.dataset.dadProgress);
              return DadLinks.timing(g,{...params,at:draft.at})?.start??0;
            }
            return params.delay||0;
          };
          const preview=()=>insertAction(()=>stageInsertion(false));
          draft.curve=DadControls.curve(chart,params,{start,time,before:cancelPreview,play:preview,
            finish:()=>{if(!matchMedia("(prefers-reduced-motion: reduce)").matches)preview()}});
        }
      }
      const grid=document.createElement("div");
      grid.className="dm-pairs";
      box.append(grid);
      for(const [key,label] of Object.entries(names)){
        if(!(key in params))continue;
        const input=document.createElement("input");
        input.id="dmValue-"+key;
        if(key==="text"){input.type="text";input.maxLength=12}
        else if(key==="color"||key==="accent")input.type="color";
        else {
          const [min,max]=shakeLimits[key]||kit.ranges[key];
          Object.assign(input,{type:"number",min,max,step:key==="count"?1:"any",required:true});
          window.DadControls?.scrub(input,key);
        }
        input.value=params[key];
        input.oninput=()=>{
          cancelPreview();
          params[key]=input.type==="number"?input.valueAsNumber:input.value;
          draft.curve?.refresh();
        };
        const row=document.createElement("label");
        row.append(label,input);grid.append(row);
      }
      $("Manage").hidden=!draft.existing||!!draft.copying;
      $("Duplicate").textContent=draft.scene?"复制一份":"复制到其他对象";
      $("Commit").textContent=draft.copying?"应用副本":draft.existing?"保存修改":shake?"应用震动":"添加图层";
      describeAction();
    }
    function describeAction(){
      const el=draft.fixed&&draft.target?draft.target:currentSlide();
      if(draft.copying){insertMessage("只给新对象添加震动。原对象保留，已有震动的目标已排除。");return}
      if(draft.scene){insertMessage("编辑画布内第 "+(draft.index+1)+" 个动作。其他动作保留，点画面可重新定位。");return}
      insertMessage(draft.shake?
        (el===currentSlide()?"整页含前景":"仅选中对象，其他内容固定")+
        (draft.at!=null?"。进度 "+draft.at+"% 触发。":el.hasAttribute("data-dad-shake")?"。应用将替换原有震动。":"。")+
        (draft.params.type==="charge"?" 先预备再短停，倍率 1 时不拉镜。":""):
        kit.catalog[draft.params.id].about+" 在画面上点选落点。");
    }
    function placeInsertion(pt){
      if(!draft)return;
      if(draft.shake){insertMessage("要换对象，请先取消试播并点选新对象。");return}
      cancelPreview();
      for(const key of ["x","y"]){
        draft.params[key]=pt[key];
        $("Value-"+key).value=pt[key];
      }
      insertAction(()=>stageInsertion(false));
    }
    function stageInsertion(commit,action="edit"){
      if(draft.group)return stageGroup(commit);
      if(action!=="delete")for(const input of $("Fields").querySelectorAll("input"))if(!input.reportValidity())return;
      cancelPreview();
      const slide=currentSlide(), {target:chosen,params,shake,fixed}=draft;
      if(chosen&&!slide.contains(chosen))throw Error("选中对象已改变，请重新选择");
      const el=shake?(fixed&&chosen?chosen:slide):draft.scene?chosen:document.createElement("canvas");
      const part=draft.existing?draft.part:step;
      const value=action==="delete"?null:shake?cues.decode("dadShake",{...params,step:part}):kit.options({...params,step:part});
      if(shake&&value&&draft.at!=null&&el===chosen){
        value.at=draft.at;
        delete value.step;
      }
      if(draft.existing&&el.getAttribute(draft.scene?"data-dad-scene":"data-dad-shake")!==draft.origin)
        throw Error("该对象已改变，请重新打开。");
      if(shake&&value&&draft.at!=null){
        const driver=el.closest("[data-dad-progress]");
        if(!driver)throw Error("按阈值触发需要同一进度容器，请先绑定联动。");
        const config=cues.decode("dadProgress",driver.dataset.dadProgress);
        if(window.DadLinks&&!window.DadLinks.timing(config,value))throw Error("进度未越过触发阈值。");
      }
      if(shake&&value?.flash&&el.matches("img,video,canvas,svg,svg *"))
        throw Error("图像本身无法承载闪光。请将闪光设为 0，或选择外层容器。");
      if(shake&&value&&el.matches("[data-dad-bind]")&&["scale","x","y","pulse"].includes(cues.decode("dadBind",el.dataset.dadBind).type))
        throw Error("进度已占用该对象的位移或缩放，请改用外层容器。");
      release();
      if(shake){
        const old=el.getAttribute("data-dad-shake");
        if(value&&draft.existing&&!draft.copying){
          const base=cues.shake({type:value.type});
          for(const key of Object.keys(value)){
            if(key==="type"||key==="at"||Object.hasOwn(draft.source,key))continue;
            if(value[key]===(key==="step"?0:base[key]))delete value[key];
          }
        }
        draft.revert=()=>old===null?el.removeAttribute("data-dad-shake"):el.setAttribute("data-dad-shake",old);
        if(value)el.dataset.dadShake=JSON.stringify(value);
        else el.removeAttribute("data-dad-shake");
      }else if(draft.scene){mutateScene(el,action,value)}else{
        el.width=1920;el.height=1080;
        el.style.cssText="position:absolute;inset:0;width:100%;height:100%;pointer-events:none";
        el.setAttribute("aria-hidden","true");
        el.dataset.dadScene=JSON.stringify([value]);
        draft.revert=()=>{el.remove();rebind()};
        slide.append(el);
        rebind();
      }
      let record;
      try{
        if(commit) record=captureChange(chosen);
        if(shake&&window.DadLinks&&value?.at!=null){
          const driver=el.closest("[data-dad-progress]");
          const at=window.DadLinks.timing(cues.decode("dadProgress",driver.dataset.dadProgress),value);
          rebuildPart(at.step,0,el);
        }else rebuildPart(step,0,chosen);
        play(true);
      }catch(err){cancelPreview();throw err}
      if(!commit){
        insertMessage("正在本页试播。应用后才保留，取消可恢复。");
        return;
      }
      retainChange(action==="delete"?"动作已删除，可撤销。":action==="duplicate"?"已复制，可在列表里单独调整。":"修改已应用，可撤销。", record);
    }
    $("Duplicate").onclick=()=>insertAction(()=>{
      if(draft.scene)return stageInsertion(true,"duplicate");
      cancelPreview();
      const owner=draft.target.closest("[data-dad-progress]");
      const choices=items.map(i=>i.el).filter(n=>n!==draft.target&&!n.hasAttribute("data-dad-shake")&&
        (draft.at==null||owner&&n.closest("[data-dad-progress]")===owner));
      if(!choices.length)throw Error("当前段没有可用对象。按进度触发的副本需要和原对象共用进度。");
      const menu=$("CopyTo");
      fill(menu,choices.map((n,i)=>[i,(i+1)+" · "+objectName(n)]),0);
      $("CopyRow").hidden=false;
      $("Manage").hidden=true;
      $("Commit").textContent="应用副本";
      draft.copying=true;
      menu.onchange=()=>{
        cancelPreview();
        const el=choices[+menu.value];
        Object.assign(draft,{focus:el,target:el,fixed:true,origin:null});
        $("Scope").value="one";
        drawSelection();describeAction();
      };
      menu.onchange();
      menu.scrollIntoView({block:"nearest"});menu.focus({preventScroll:true});
    });
    $("Delete").onclick=()=>insertAction(()=>{
      if($("Delete").textContent!=="确认删除"){$("Delete").textContent="确认删除";return}
      stageInsertion(true,"delete");
    });
    $("Link").onclick=()=>safe(()=>openGroup(target()?.el.closest("[data-dad-progress]")||null));
    $("Atlas").onclick=()=>{
      if(draft){cancelInsertion();return}
      beginInsertion(target()?.el||null);
      fillActions();
      const original=draft.target?.dataset.dadShake;
      if(original){
        try{
          const existing=cues.decode("dadShake",original);
          draft.at=existing.at;
          chooseAction(existing.type||"impact",existing);
        }catch{chooseAction("charge");insertMessage("原震动声明无效，可试播并替换。")}
      }else chooseAction("charge");
      side.scrollTop=0;
    };
    $("Action").onchange=e=>insertAction(()=>{
      const id=e.target.value;
      const old=draft.params,shake=Object.hasOwn(cues.names,id);
      const next=shake?{}:{...kit.catalog[id].defaults};
      if(draft.existing){
        const allowed=shake?cues.shake({type:id}):kit.options({id});
        for(const k of Object.keys(allowed))if(k!=="type"&&k!=="id"&&k in old)next[k]=old[k];
      }
      chooseAction(id,next);
    });
    $("Sonar").onclick=()=>insertAction(()=>chooseAction("charge",cues.sonar));
    $("Read").onclick=()=>insertAction(()=>{
      const {id,fixed,...params}=JSON.parse($("Payload").value);
      if(typeof id!=="string")throw Error("请选择有效的图集动作");
      if(id==="shake"){
        if(!Object.hasOwn(cues.names,params.type))throw Error("未知震动预设");
        const prior=draft.fixed;
        if(fixed!==undefined&&typeof fixed!=="boolean")throw Error("前景选项无效");
        if(!draft.existing)draft.fixed=fixed!==false;
        try{chooseAction(params.type,params)}catch(e){draft.fixed=prior;throw e}
      }else{
        if(!Object.hasOwn(kit.catalog,id))throw Error("仅支持独立图层或对象震动");
        chooseAction(id,params);
      }
      $("FromAtlas").open=false;
      $("Payload").value="";
    });
    $("Insert").addEventListener("dad:scrubend",()=>{
      if(draft&&!matchMedia("(prefers-reduced-motion: reduce)").matches)
        insertAction(()=>stageInsertion(false));
    });
    $("Try").onclick=()=>insertAction(()=>stageInsertion(false));
    $("Commit").onclick=()=>insertAction(()=>stageInsertion(true));
    $("Back").onclick=cancelInsertion;

    function adjust(k, v) {
      safe(() => {
        change({ [k]: v });
        play(true);
      });
    }
    for (const [key, name] of Object.entries({
      duration: "时长",
      delay: "延迟",
      distance: "位移",
      blur: "模糊",
    })) {
      const [min, max, stepSize] = limits[key];
      const row = document.createElement("div");
      row.id = "dm" + key;
      const unit = stepSize < 1 ? "秒" : "px";
      row.innerHTML = "<span>" + name + "</span>";
      for (const type of ["range", "number"]) {
        const input = document.createElement("input");
        Object.assign(input, { type, min, max, step: stepSize });
        input.setAttribute("aria-label", name + "（" + unit + "）");
        input.oninput = () => {
          if (type === "range") row.querySelector("input[type=number]").value = input.value;
          else if(input.validity.valid)row.querySelector("input[type=range]").value=input.value;
        };
        input.onchange = () => {
          if (!input.value || !input.validity.valid) {
            input.value = target().p[key];
            status("可调范围 " + min + " – " + max + " " + unit);
            return;
          }
          adjust(key, +input.value);
        };
        if(type==="number")window.DadControls?.scrub(input,key);
        row.append(input);
      }
      row.append(unit);
      $("Sliders").append(row);
    }
    // The gallery runs a second clip against a disposable text node. It never
    // changes the slide or history until the user chooses Apply.
    const gallery = $("Gallery");
    const sample = $("Sample");
    let trial = null,
      trialRaf = 0,
      trialFrame = 0,
      trialMax = 1,
      trialKey = "",
      trialItem = null;
    function pauseTrial() {
      cancelAnimationFrame(trialRaf);
      trialRaf = 0;
      $("PreviewToggle").innerHTML = playIcon;
    }
    function clearTrial() {
      pauseTrial();
      trial?.dispose();
      trial = null;
      sample.replaceChildren();
    }
    function dismissGallery() {
      if (!gallery.open) return;
      clearTrial();
      gallery.close();
      trialItem = null;
    }
    function seekTrial(n) {
      if (!trial) return;
      trialFrame = clamp(Math.round(n), 0, trialMax);
      trial.seek(trialFrame / fps);
      $("PreviewTime").value = trialFrame;
      $("PreviewSeconds").textContent = (trialFrame / fps).toFixed(2) + " s";
    }
    function playTrial(restart = false) {
      pauseTrial();
      if (!trial) return;
      if (restart || trialFrame === trialMax) seekTrial(0);
      const start = performance.now() - (trialFrame * 1000) / fps;
      $("PreviewToggle").innerHTML = pauseIcon;
      function tick(now) {
        if (!trial) return;
        seekTrial(((now - start) * fps) / 1000);
        if (trialFrame >= trialMax) pauseTrial();
        else trialRaf = requestAnimationFrame(tick);
      }
      trialRaf = requestAnimationFrame(tick);
    }
    function previewText(fx) {
      const item = trialItem;
      if (!item || !item.allowed.includes(fx)) return;
      clearTrial();
      trialKey = fx;
      const [name, duration, ease, distance, blur, about] = textPresets[fx];
      const chosen = fx === item.p.fx;
      for (const btn of $("Choices").querySelectorAll("button")) {
        btn.setAttribute("aria-pressed", String(fx === btn.dataset.preset));
      }
      $("PresetName").textContent = name;
      $("PresetKey").textContent = fx;
      $("PresetAbout").textContent = about;
      $("Use").textContent = chosen ? "正在使用" : "应用预设";
      $("Use").disabled = chosen;
      const graphemes = Array.from(
        new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(item.text),
        (x) => x.segment,
      );
      const display = graphemes.length <= 36 ? item.text : graphemes.slice(0, 35).join("") + "…";
      const style = getComputedStyle(item.el);
      sample.textContent = display;
      sample.style.fontFamily = style.fontFamily;
      sample.style.fontWeight = style.fontWeight;
      sample.style.whiteSpace = "nowrap";
      sample.style.fontSize = "54px";
      // Use real glyph widths for CJK, mixed numerals and narrow Latin text.
      previewWidth = $("PreviewWindow").clientWidth;
      const maxWidth = previewWidth - 50;
      const px = (54 * maxWidth) / Math.max(1, sample.scrollWidth);
      sample.style.fontSize = clamp(px < 22 ? px * 1.8 : px, 15, 58) + "px";
      sample.style.whiteSpace = px < 22 ? "normal" : "nowrap";
      const p = chosen ? { ...item.p, delay: 0 } : { fx, duration, ease, distance, blur, delay: 0 };
      trial = makeClip([{ el: sample, p }]);
      trialMax = Math.max(1, Math.ceil(trial.duration * fps - 1e-7));
      $("PreviewTime").max = trialMax;
      if (matchMedia("(prefers-reduced-motion: reduce)").matches) seekTrial(trialMax);
      else playTrial(true);
    }
    for (const [index, [id, [name]]] of Object.entries(textPresets).entries()) {
      if (index === 0 || index === 5) {
        const caption = document.createElement("span");
        caption.textContent = index === 0 ? "字形与空间" : "解码与刷新";
        $("Choices").append(caption);
      }
      const button = document.createElement("button");
      button.dataset.preset = id;
      button.textContent = name;
      button.onclick = () => previewText(id);
      $("Choices").append(button);
    }
    $("Browse").onclick = () => {
      const item = target();
      if (!item?.canTypeset) return;
      pause();
      trialItem = item;
      gallery.showModal();
      previewText(Object.hasOwn(textPresets, item.p.fx) ? item.p.fx : "split");
    };
    $("PreviewTime").oninput = (e) => {
      pauseTrial();
      seekTrial(+e.target.value);
    };
    $("PreviewToggle").onclick = () => (trialRaf ? pauseTrial() : playTrial());
    $("Repeat").onclick = () => playTrial(true);
    $("Dismiss").onclick = dismissGallery;
    gallery.oncancel = (e) => {
      e.preventDefault();
      dismissGallery();
    };
    $("Use").onclick = () => {
      const current = trialItem;
      dismissGallery();
      if (current === target() && current.el.isConnected) adjust("fx", trialKey);
    };
    // Refit the specimen if the viewport is resized while the dialog stays open.
    let previewWidth = 0;
    const previewObserver = new ResizeObserver(() => {
      const w = $("PreviewWindow").clientWidth;
      if (gallery.open && trial && w && w !== previewWidth) {
        const current = trialFrame,
          running = !!trialRaf;
        previewText(trialKey);
        pauseTrial();
        seekTrial(current);
        if (running && current < trialMax) playTrial();
      }
      previewWidth = w;
    });
    previewObserver.observe($("PreviewWindow"));
    $("Page").onchange = (e) => segment(+e.target.value, 0);
    $("Step").onchange = (e) => segment(stage.index + 1, +e.target.value);
    $("Target").onchange = (e) => focusItem(+e.target.value);
    $("Fx").onchange = (e) => adjust("fx", e.target.value);
    $("Ease").onchange = (e) => adjust("ease", e.target.value);
    $("Save").onclick = () => save();
    $("Publish").onclick = () => save(true);
    $("Undo").onclick = () => moveHistory("Undo");
    $("Redo").onclick = () => moveHistory("Redo");
    $("Close").onclick = close;
    $("Replay").onclick = () => play(true);
    $("Play").onclick = () => (player ? pause() : play());
    $("Seek").oninput = (e) => {
      pause();
      seek(+e.target.value);
    };
    $("Next").onclick = () => {
      pause();
      seek(frame + 1);
    };
    $("Prev").onclick = () => {
      pause();
      seek(frame - 1);
    };
    $("Note").onfocus = pause;
    $("Add").onclick = addNote;
    $("ClearBox").onclick = () => {
      region = null;
      seek(frame);
    };
    $("Import").onclick = () => {
      $("Changes").hidden = false;
      $("Json").focus();
    };
    $("Cancel").onclick = () => {
      $("Changes").hidden = true;
    };
    $("Apply").onclick = () => safe(() => apply($("Json").value.trim()));
    $("Export").onclick = () =>
      window.editor.downloadText(
        JSON.stringify(handoff(), null, 2),
        "motion-notes.json",
        "application/json;charset=utf-8",
      );
    $("Copy").onclick = async () => {
      try {
        await navigator.clipboard.writeText(JSON.stringify(handoff(), null, 2));
        status("已复制批注，请粘贴给 Agent。");
      } catch {
        status("无法访问剪贴板，请用「导出批注」。");
      }
    };
    function keydown(e) {
      if (!active || e.isComposing) return;
      if (!$("Insert").hidden && e.key==="Escape"){e.preventDefault();e.stopImmediatePropagation();cancelInsertion();return}
      if ((e.metaKey || e.ctrlKey) && !e.altKey) {
        const key = e.key.toLowerCase();
        const input = e.composedPath()[0];
        const typing = input?.matches?.("textarea,input:not([type=range]):not([type=checkbox])") ||
          input?.isContentEditable;
        if (key === "s" || (["z","y"].includes(key) && !typing)) {
          e.preventDefault();
          e.stopImmediatePropagation();
          if (gallery.open || e.repeat) return;
          if (key === "s") {
            if (typing && !draft) input.blur();
            save(false, e.shiftKey);
          } else moveHistory(key === "y" || e.shiftKey ? "Redo" : "Undo");
          return;
        }
      }
      if (gallery.open) {
        if (e.key === "Escape") {
          e.preventDefault();
          dismissGallery();
        } else if (e.key === " " && !e.target.matches("button,input")) {
          e.preventDefault();
          $("PreviewToggle").click();
        }
        // Let native dialog tab navigation and range keys work, but don't page the stage.
        if (e.key !== "Tab") e.stopImmediatePropagation();
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        close();
        return;
      }
      if (e.metaKey || e.altKey || e.ctrlKey) return;
      if(e.target.id==="dmCurve"&&e.composedPath()[0]?.matches?.("input,button,select"))return;
      if (e.target.matches?.("input[type=number],input[type=text],textarea,[contenteditable=true]")) return;
      const key = e.key.toLowerCase();
      if (key !== "m" && e.target.matches?.("select,input[type=range]:not(#dmSeek)")) return;
      const actions = {
        m: close,
        p: () => play(true),
        " ": () => (player ? pause() : play()),
        arrowright: () => {
          pause();
          seek(frame + 1);
        },
        arrowleft: () => {
          pause();
          seek(frame - 1);
        },
        home: () => {
          pause();
          seek(0);
        },
        end: () => {
          pause();
          seek(total);
        },
        pagedown: () => segment(stage.index + 2, 0),
        pageup: () => segment(stage.index, 0),
      };
      if (key === "e") {
        close();
        return;
      }
      if (!Object.hasOwn(actions, key) && !/^[0-9rfg]$/.test(key)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (!e.repeat || key.startsWith("arrow")) actions[key]?.();
    }
    window.addEventListener("keydown", keydown, true);
    window.addEventListener("resize", layout);
    window.addEventListener("beforeunload", (event) => {
      if (window.editor?.hasUnsavedChanges()) {
        event.preventDefault();
        event.returnValue = "";
      }
    });
    const guard = document.createElement("style");
    guard.textContent =
      ":host([data-dad-preview]) .overlay,:host([data-dad-preview]) .tapzones{display:none!important}";
    stage.shadowRoot?.append(guard);
    return {
      get active() {
        return active;
      },
      open,
      close,
      pause,
      play,
      apply,
      handoff,
      cleanHTML,
      inspect: () => ({ ...ref(), maxFrame: total, playing: !!player, active }),
      seek(page, step, frame) {
        open();
        segment(page, step, frame);
        return ref();
      },
      frame(n) {
        pause();
        seek(n);
        return ref();
      },
      locate(note) {
        open();
        locate(note.target, note.region);
        return ref();
      },
    };
  }
  window.DeckMotionStudio = { mount };
})();
