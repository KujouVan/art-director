/* Shared intake. Only classic PowerPoint projects live in state.projects. */
(() => {
  const dialog = $("#studio-create"),
    form = $("#studio-form"),
    f = form.elements;
  const submit = form.querySelector("[type=submit]"),
    info = $("#studio-info");
  let data = { items: [], styles: [], available: false },
    filter = "all",
    requestId = 0,
    busy = false;
  const format = () => f.output.value;
  let lastFormat, htmlStyle, pptStyle;
  const show = (s, yes) => {
    $(s).hidden = !yes;
  };
  const image = (url, alt) => {
    const node = el("img");
    node.loading = "lazy";
    node.src = url;
    node.alt = alt;
    return node;
  };
  function setFilter(value) {
    filter = value;
    document
      .querySelectorAll("#studio-filter [data-format]")
      .forEach((b) => b.setAttribute("aria-pressed", b.dataset.format === value));
    portfolio.arrange(filter);
  }
  document
    .querySelectorAll("#studio-filter [data-format]")
    .forEach((b) => (b.onclick = () => setFilter(b.dataset.format)));
  async function reload() {
    const token = ++requestId;
    try {
      const result = await api("/api/studio/list");
      if (token !== requestId) return;
      const changed = JSON.stringify(data) !== JSON.stringify(result);
      data = result;
      const recovering = info.classList.contains("error");
      info.classList.remove("error");
      if (changed || recovering || !portfolio.read().studioReady) render();
      portfolio.loaded("studio");
    } catch (e) {
      if (token !== requestId) return;
      info.classList.add("error");
      info.textContent = "新建任务列表暂不可用。" + e.message;
      portfolio.loaded("studio", info.textContent);
    }
  }
  function localMotion() {
    const mode = f.motionMode.value;
    const local = mode === "pick" ? [...document.querySelectorAll("#local-motion-picks input:checked")].map(n => n.value) : [];
    if (mode === "pick" && (local.length < 1 || local.length > 3)) throw Error("请选择 1 至 3 个本地收藏");
    return {mode, local};
  }
  function check() {
    const web = format() === "html",
      kind = f.inputKind.value;
    const direct = !web && kind === "ppt";
    if (kind === "topic" && f.method.value === "quick") f.method.value = "chat";
    const quick = !direct && f.method.value === "quick",
      ai = !quick && !direct;
    return {
      web,
      kind,
      direct,
      quick,
      ai,
      file: kind === "ppt" || kind === "doc",
      still: f.intensity.value === "static",
    };
  }
  const chooser = $("#studio-chooser");
  const choices = $("#chooser-grid");
  const samples = $(".studio-refs");
  const advanced = $("#studio-advanced");
  const intensities = $("#strength-options");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let listed = "";
  function styleTile(style, full) {
    const item = el("button", undefined, "style-tile");
    item.type = "button";
    const id = style?.id || "";
    item.dataset.id = id;
    item.setAttribute("aria-pressed",String(f.style.value === id));
    item.title = style?.name || "AI 自主选择";
    item.append(style ? artLibrary.thumbnail(style) : el("span",undefined,"tile-auto"), el("span",item.title));
    item.onclick = () => {
      f.style.value = id;
      if (full) chooser.close();
      f.style.dispatchEvent(new Event("change", {bubbles:true}));
    };
    return item;
  }
  function styleTiles(web) {
    const options = web ? [null,...state.styles] : state.styles;
    const picked = state.styles.find(s=>s.id===f.style.value);
    const short = options.slice(0,3);
    show("#style-direction", !web && !!picked?.description);
    $("#style-direction").textContent = picked?.description || "";
    if (picked && !short.includes(picked)) short.splice(web ? 1 : 0, 1, picked);
    const key = JSON.stringify(short.map(s=>s?.id || ""));
    if (key !== listed) {
      listed = key;
      samples.replaceChildren(...short.map(s=>styleTile(s,false)));
    }
    for (const b of samples.children) b.setAttribute("aria-pressed",String(b.dataset.id === f.style.value));
    $("#browse-styles").textContent = "全部风格（" + state.styles.length + "）";
  }
  $("#browse-styles").onclick = () => {
    const all = format() === "html" ? [null,...state.styles] : state.styles;
    choices.replaceChildren(...all.map(s=>styleTile(s,true)));
    chooser.showModal();
    choices.scrollTop = 0;
    choices.querySelector('[aria-pressed="true"]')?.scrollIntoView({block:"nearest"});
  };
  function demo(b, explicit=false) {
    if (b.disabled || (reduced.matches && !explicit)) return;
    const dot = b.querySelector("i");
    const mode = b.dataset.level;
    if (mode === "static") return;
    const tracks = {
      restrained:["translateX(-10px)","translateX(0)"],
      standard:["translateX(-23px) scale(.6)","translateX(3px) scale(1.1)","none"],
      cinematic:["translateX(-12px) scale(.8)","translateX(-18px) scale(.55)",
        "translateX(6px) scale(1.45)","translateX(-3px) scale(.93)","translateX(1px)","none"],
    };
    const frames = tracks[mode];
    const offsets = {restrained:[0,1], standard:[0,.69,1], cinematic:[0,.32,.51,.64,.76,1]};
    dot.getAnimations().forEach(a=>a.cancel());
    dot.animate(frames.map((transform,i)=>({transform,offset:offsets[mode][i],opacity:i?1:.25})),{
      duration:mode==="cinematic"?960:720, easing:mode==="cinematic"?"linear":"cubic-bezier(.22,.75,.28,1)",
    });
  }
  for (const option of f.intensity.options) {
    const b = el("button");
    b.type = "button";
    b.dataset.level = option.value;
    const glyph = el("span");
    glyph.setAttribute("aria-hidden","true");
    glyph.append(el("i"));
    b.append(glyph,option.textContent);
    b.onpointerenter = e => { if(e.pointerType === "mouse") demo(b); };
    b.onclick = () => {
      f.intensity.value = option.value;
      f.intensity.dispatchEvent(new Event("change",{bubbles:true}));
      demo(b);
    };
    intensities.append(b);
  }
  $("#motion-demo").onclick = () => demo(intensities.querySelector('[aria-pressed="true"]'),true);
  function reflectMotion(still,quick) {
    for (const b of intensities.children) {
      b.setAttribute("aria-pressed",String(b.dataset.level===f.intensity.value));
      b.disabled = quick && b.dataset.level==="cinematic";
      b.title = b.disabled ? "强表现需要 AI 创作" : b.textContent;
    }
    show("#motion-demo",!still);
    show("#transition-choice",!still);
    $("#advanced-summary").textContent = still ? "字体" :
      [f.playback.selectedOptions[0].textContent,f.transition.selectedOptions[0].textContent].join(" · ");
  }
  advanced.ontoggle = () => {
    if (advanced.open && dialog.open) advanced.scrollIntoView({block:"nearest"});
  };
  function sync() {
    const { web, kind, direct, quick, ai, file, still } = check();
    const chosen = !!format();
    dialog.classList.toggle("has-target",chosen);
    show("#studio-details", chosen);
    submit.disabled = !chosen || busy;
    if (!chosen) {
      $("#studio-summary").textContent = "请先选择生成格式";
      submit.textContent = "下一步";
      return;
    }
    if (format() !== lastFormat) {
      $(".studio-body").scrollTop = 0;
      show("#studio-choice-name",false);
      if (lastFormat === "html") htmlStyle = f.style.value;
      if (lastFormat === "pptx") pptStyle = f.style.value;
      const automatic = f.style.querySelector('option[value=""]');
      automatic.hidden = automatic.disabled = !web;
      f.style.value = web ? htmlStyle : pptStyle;
      lastFormat = format();
    }
    f.method.querySelector("[value=quick]").disabled = kind === "topic";
    show("#open-existing-html", web);
    f.inputKind.querySelector('[value="ppt"]').textContent = web ? "PPTX 转 HTML" : "已有 PPTX";
    show("#method-choice", !direct);
    show("#title-choice", !direct);
    show("#source-choice", file);
    show("#text-choice", kind === "text");
    f.source.required = file;
    f.title.required = !direct;
    f.text.required = kind === "text";
    f.pages.disabled = !ai;
    f.source.accept = kind === "ppt" ? ".pptx" : ".pdf,.docx,.txt,.md";
    $("#source-label").textContent =
      kind === "ppt" ? (web ? "选择要转为 HTML 的 PPTX 文件" : "选择 PPTX 原稿") : "选择 DOCX、PDF、TXT 或 Markdown";
    show("#notes-choice", ai);
    show("#ai-options", ai);
    show("#cover-choice", web);
    show("#style-options", !quick);
    show("#theme-choice", quick);
    show("#web-options", web);
    show("#reference-choice", ai);
    show("#motion-options", web && ai && !still);
    show("#motion-design", web && !still);
    show("#expression-choice", ai);
    show("#step-choice", web && !still && f.playback.value === "manual");
    f.transition.disabled = f.playback.disabled = still;
    f.expression.disabled = still || quick;
    f.steps.disabled = still || f.playback.value === "auto";
    f.transition.querySelector("[value=auto]").textContent = quick ? "默认交叉淡化" : "AI 按页选择";
    f.intensity.querySelector("[value=cinematic]").disabled = quick;
    if (quick && f.intensity.value === "cinematic") f.intensity.value = "standard";
    $("#notes-label").textContent = kind === "topic" ? "主题说明与设计要求" : "补充要求";
    if (!quick) styleTiles(web);
    if (web) reflectMotion(still,quick);
    show("#local-motion-picks", web && ai && !still && f.motionMode.value === "pick");
    $("#studio-route").textContent = direct
      ? "保留原稿，进入熟悉的 PowerPoint 分析、选封面和重设计流程。"
      : quick
        ? kind === "ppt"
          ? "提取文字、表格和图片重新排版。原版式、图表和动画无法直接继承。"
          : "按原文自动分页，文档仅提取文字。快速排版不会改写内容或生成插图。"
        : f.method.value === "chat"
          ? "在「我的项目」复制任务给 Codex 或 Antigravity，完成后点「检查并接收」。"
          : "提交后启动本机 Codex CLI，使用当前登录账号及模型额度。";
    $("#studio-next").textContent = web
      ? still
        ? "静态稿只检查排版和编辑功能。关闭动画、转场和自动连播。"
        : f.playback.value === "auto"
          ? "自动播放到最后一页。放映时按 A 暂停或继续连播，手动翻页会暂停连播。"
          : quick
            ? "自动检查排版与动效。解压 ZIP 后打开 index.html。"
            : "先看封面与动态分镜，完成后可查看逐页校样和关键帧。"
      : direct
        ? "后续可在「项目设计」更换风格、选择字体、设置原生动画。"
        : "先制作可编辑初稿，再从项目卡片进入原有 PPT 美术重设计流程。";
    $("#studio-summary").textContent = web ? "HTML  ·  离线 ZIP  ·  " + f.intensity.selectedOptions[0].textContent : "PowerPoint  ·  .pptx";
    submit.textContent = direct
      ? "导入并重设计 PPTX"
      : web
        ? quick
          ? "生成 HTML"
          : "创建 HTML 提案"
        : "生成 PPTX 初稿";
  }
  async function launch(useStyle = false) {
    if (!state) await refresh();
    await reload();
    form.reset();
    listed = "";
    advanced.open = false;
    const chosenName = useStyle ? state.styles.find(s => s.id === selected)?.name : "";
    $("#studio-choice-name").textContent = chosenName || "";
    show("#studio-choice-name",!!chosenName);
    $("#studio-error").textContent = "";
    lastFormat = null;
    pptStyle = selected || state.styles[0]?.id || "";
    htmlStyle = useStyle ? selected || "" : "";
    f.style.replaceChildren(new Option("AI 自主选择", ""), ...state.styles.map((s) => new Option(s.name, s.id)));
    const picks = $("#local-motion-picks");
    picks.replaceChildren(el("span","选择 1 至 3 个收藏作为参考"));
    for (const style of data.styles) {
      const label = el("label");
      const cb = el("input");
      cb.type = "checkbox";
      cb.value = style.id;
      const preview = image("/api/studio/motion/" + style.id, "");
      label.append(cb, preview, el("span", style.title));
      label.title = style.usage;
      picks.append(label);
    }
    if (!data.styles.length) picks.textContent = "还没有本地收藏，可使用自动匹配或自由创作。";
    f.method.querySelector("[value=codex]").disabled = !state.executor?.available;
    f.output[1].disabled = !data.available;
    show("#studio-unavailable", !data.available);
    sync();
    dialog.showModal();
    $(".studio-body").scrollTop = 0;
    try {
      fontData = fontData || (await api("/api/fonts"));
      const families = [
        ...new Set(
          fontData.fonts
            .filter((f) => f.render_ok !== false)
            .map((f) => f.family)
            .filter(Boolean),
        ),
      ];
      $("#studio-fonts").replaceChildren(...families.sort().map((t) => new Option(t, t)));
    } catch {
      /* A missing font catalog should not block PowerPoint intake. */
    }
  }
  $("#studio-launch").onclick = () => launch().catch((e) => toast(e.message));
  $("#use-style").onclick = () => launch(true).catch(e => toast(e.message));
  $("#studio-close").onclick = () => dialog.close();
  dialog.oncancel = (e) => {
    if (busy) e.preventDefault();
  };
  form.onchange = (e) => {
    $("#studio-error").textContent = "";
    if (e.target === f.inputKind) f.source.value = "";
    if (e.target === f.motionMode && f.motionMode.value === "pick")
      requestAnimationFrame(() => $("#local-motion-picks").scrollIntoView({block:"nearest"}));
    if (e.target === f.source && f.source.files[0] && !f.title.value)
      f.title.value = f.source.files[0].name.replace(/\.[^.]+$/, "").slice(0, 64);
    sync();
  };
  const upload = async (file) => (file ? { name: file.name, data: await base64(file) } : null);
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (busy || !format()) return;
    const { web, kind, direct, quick, ai, file, still } = check(),
      output_format = format();
    busy = true;
    submit.disabled = true;
    $("#studio-close").disabled = true;
    form.inert = true;
    $("#studio-error").textContent = "";
    submit.textContent = "正在提交…";
    try {
      const src = file ? f.source.files[0] : null,
        ref = ai ? f.reference.files[0] : null;
      if ((src?.size || 0) + (ref?.size || 0) > 100000000) throw Error("资料和参考合计不能超过 100 MB");
      if (file && !f.source.accept.split(",").some((ext) => src.name.toLowerCase().endsWith(ext)))
        throw Error("请选择与输入类型一致的文件");
      const source = await upload(src);
      if (direct) {
        await api("/api/project", {
          ...source,
          output_format,
          style: f.style.value,
          motion_strategy: "native",
        });
      } else {
        await api("/api/studio/new", {
          output_format,
          title: f.title.value,
          source,
          reference: await upload(ref),
          text: kind === "text" ? f.text.value : "",
          notes: ai ? f.notes.value : "",
          method: f.method.value,
          style: quick ? "" : f.style.value,
          theme: quick ? f.theme.value : "atlas",
          font: web ? f.font.value.trim() : "",
          ...(web && ai && !still ? { motion_refs: localMotion() } : {}),
          pages: ai ? Number(f.pages.value) : 8,
          covers: web && ai ? Number(f.covers.value) : 1,
          intensity: web ? f.intensity.value : "standard",
          transition: web && !still ? f.transition.value : "none",
          click: web && !still && f.playback.value === "manual" && f.steps.checked,
          ...(web ? {
            playback: still ? "manual" : f.playback.value,
            expression: ai && !still ? f.expression.value : "auto",
            static_requested: still,
          } : {}),
        });
      }
      dialog.close();
      window.designProject = null;
      showPage("project");
      portfolio.reset();
      setFilter(output_format);
      await Promise.all([reload(), refresh()]);
      toast(direct ? "PPTX 已进入原稿分析" : output_format.toUpperCase() + " 任务已创建");
    } catch (err) {
      if (dialog.open) $("#studio-error").textContent = err.message;
      else toast(err.message);
    } finally {
      busy = false;
      form.inert = false;
      $("#studio-close").disabled = false;
      sync();
    }
  };

  function link(label, url, primary = false, download = false) {
    const a = el("a", label, "studio-link" + (primary ? " primary" : ""));
    a.href = url;
    if (download) a.download = "";
    else {
      a.target = "_blank";
      a.rel = "noopener";
    }
    return a;
  }
  $("#open-existing-html").onclick = () => {
    const decks = data.items.filter(p => p.output_format === "html" && ["ready", "external"].includes(p.status));
    const list = el("div", undefined, "studio-html-list");
    for (const deck of decks) {
      const entry = link("", "/api/studio/play/" + encodeURIComponent(deck.id));
      entry.append(el("strong", deck.title), el("span", deck.pages + " 页  ↗"));
      list.append(entry);
    }
    const help = decks.length
      ? "此处打开普通放映页。需要覆盖保存时，请从项目详情选择「编辑并保存」。"
      : "还没有可打开的 HTML 演示。关闭此窗口即可继续新建。";
    modal("已有 HTML 项目", [el("p", help), list]);
  };
  // Project commands are shared by the classic detail view and the React menu.
  function htmlActions(p, actions, act) {
    const revision = () => api("/api/studio/history", { id: p.id });
    const group = (...nodes) => {
      const bar = el("div", undefined, "actions");
      bar.append(...nodes);
      return bar;
    };
    if (p.status === "external") {
      actions.append(button("复制到工作台", async () => {
        const created = await act("copy-deck");
        portfolio.reset();
        setFilter("html");
        portfolio.open(created.id);
        toast("已建立可编辑副本，原目录保持不变。");
      }, "primary"));
      return;
    }

    actions.append(button("编辑并保存", async () => {
      const result = await api("/api/studio/edit", { id: p.id });
      const open = link("信任并打开编辑器 ↗", result.url, true);
      open.addEventListener("click", () => $("#editor").close(), { once: true });
      modal(p.title + " · 编辑第 " + result.revision + " 版", [
        el("p", "编辑器会运行工程自带的脚本，并允许写回这个工程。只打开你信任的作品。"),
        el("p", "按 E 调整内容，按 M 调整动效。Ctrl+S 覆盖当前稿并保留历史，Ctrl+Shift+S 另存完整工程 ZIP。", "muted"),
        group(open, button("取消", () => $("#editor").close())),
      ]);
    }, "primary"));

    actions.append(button("版本历史", async () => {
      const state = await revision();
      const list = el("div", undefined, "studio-versions");
      for (const v of state.versions) {
        const restore = button("恢复第 " + v.revision + " 版", async () => {
          if (!confirm(`将第 ${v.revision} 版的内容、素材和运行时恢复为新版本？当前稿仍会保留。`)) return;
          const result = await act("restore", { base: state.base, revision: v.revision });
          $("#editor").close();
          toast("当前为第 " + result.revision + " 版。请重新打开编辑器。");
        });
        const label = el("div");
        label.append(el("strong", v.reason), el("small",
          new Date(v.updated_at * 1000).toLocaleString() + " · " + v.pages + " 页", "muted"));
        list.append(group(label, restore));
      }
      if (!state.versions.length) list.append(el("p", "还没有历史版本。第一次修改并保存后，可在这里恢复原稿。"));
      modal(p.title + " · 当前第 " + state.revision + " 版", [
        el("p", "恢复前请保存其他窗口的修改。恢复会创建新版本，旧任务不能覆盖新稿。", "muted"), list,
      ]);
    }));

    function showTask(task, stale) {
      const path = el("textarea");
      path.readOnly = true;
      path.rows = 3;
      path.setAttribute("aria-label", "修改任务说明");
      path.value = "请读取这个 Art Director 修改任务，按要求只改任务副本，完成后告诉我回工作台检查。\n" + task.path;
      const copyTask = button("复制修改任务", async () => {
        try {
          await navigator.clipboard.writeText(path.value);
          toast("已复制。请粘贴到能读取本机文件的 Agent 对话中。");
        } catch {
          path.focus();
          path.select();
          toast("已选中任务说明，按 Ctrl+C 复制。");
        }
      });
      const apply = button("检查并应用修改", async () => {
        if (!confirm("将运行候选稿中的脚本进行检查。请确认来源可信，检查通过后会写回工程并保留历史。")) return;
        apply.textContent = "正在检查候选稿…";
        try {
          const result = await act("apply-edit", { task: task.id });
          $("#editor").close();
          toast("已应用到第 " + result.revision + " 版，请复核实际画面。");
        } finally {
          apply.textContent = "检查并应用修改";
        }
      }, "primary");
      apply.disabled = stale;
      const finish = button("结束任务", async () => {
        if (!confirm("停止接收这个任务？磁盘上的任务副本会保留。")) return;
        await act("end-edit", { task: task.id });
        $("#editor").close();
        toast("任务已结束，未改动当前稿。");
      });
      modal(p.title + " · 修改第 " + task.revision + " 版", [
        el("p", stale ? "当前稿已经变化。旧任务不能再写回，请保留需要的内容，结束任务后从当前稿重新创建。"
          : "将说明复制给 Agent。任务使用独立的工程副本，完成后请先查看修改，再回到这里应用。"),
        path, group(copyTask, apply, finish),
      ]);
    }
    actions.append(button(p.edit_task ? "查看修改任务" : "交给 Agent 修改", async () => {
      const state = await revision();
      if (p.edit_task) return showTask(p.edit_task, state.base !== p.edit_task.base);
      const scope = el("textarea");
      scope.rows = 4;
      scope.maxLength = 4000;
      scope.placeholder = "例如，只调整第 2 页的层次，保留封面标题和动效时间。";
      scope.setAttribute("aria-label", "修改范围");
      const create = button("建立任务副本", async () => {
        if (!scope.value.trim()) { scope.focus(); throw Error("请填写修改范围"); }
        const task = await act("checkout", { base: state.base, scope: scope.value.trim() });
        showTask(task, false);
      }, "primary");
      modal(p.title + " · 交给 Agent 修改", [
        el("p", "基于已保存的第 " + state.revision + " 版建立副本。若另一窗口仍在编辑，请先保存并重新打开此对话框。"),
        scope, group(create, button("取消", () => $("#editor").close())),
      ]);
      scope.focus();
    }));
  }

  function renderRow(p) {
    const web = p.output_format === "html",
      ready = ["ready", "external"].includes(p.status);
    const row = el("article", undefined, "project studio-row");
    if (p.status === "external") row.classList.add("studio-existing");
    row.dataset.outputFormat = p.output_format;
    row.dataset.updated = p.updated_at;
    const url = (kind, part = "") => "/api/studio/" + kind + "/" + p.id + part;
    const proof = (name) => url("image", "/" + name + ".png") + "?v=" + p.updated_at;
    row.dataset.pid = p.id;
    row.dataset.pages = p.pages || 0;
    if (p.poster) {
      const base = url("poster", "/");
      row.dataset.cover = base + "cover.webp?v=" + p.poster.stamp;
      if (p.poster.motion) row.dataset.reel = base + "motion.webp?v=" + p.poster.stamp;
    } else if (web && p.proof) row.dataset.cover = proof("slide-1");
    else if (p.status === "choose" && p.covers) row.dataset.cover = proof("cover-1");
    const act = async (kind, params = {}) => {
      const res = await api("/api/studio/" + kind, { id: p.id, ...params });
      await reload();
      return res;
    };
    const type =
      p.status === "external"
        ? "本地演示"
        : p.method === "quick"
          ? "快速排版"
          : p.stage === "concept"
            ? "视觉提案"
            : web
              ? "整稿制作"
              : "内容初稿";
    const labels = {
      running: "处理中",
      failed: "待修正",
      waiting: "等待聊天完成",
      interrupted: "已中断",
      choose: "待选封面",
      blocked: "待恢复",
      ready: web ? (p.review_pending ? "已保存，待复核" : "可放映") : "初稿就绪",
      external: "可放映",
    };
    row.dataset.status = labels[p.status] || p.status;
    if (web && ready) row.dataset.play = url("play");
    const playback = p.output_format !== "html" || !p.intensity ? "" :
      p.intensity === "static" ? "静态" : p.playback === "auto" ? "自动连播" : "点击演示";
    const pages =
      ready || p.proof ? p.pages + " 页" : p.method === "quick" ? "自动分页" : "目标 " + p.pages + " 页";
    row.append(
      el("span", p.output_format.toUpperCase(), "output-badge"),
      el("h2", p.title),
      el(
        "p",
        [p.method === "copy" ? "本地副本" : type, pages, playback, p.revision && "第 " + p.revision + " 版", labels[p.status], p.rating != null ? "美术自评 " + p.rating + " 分" : ""]
          .filter(Boolean)
          .join(" · "),
        "muted",
      ),
    );
    if (p.detail && !ready) row.append(el("p", p.detail, "studio-status"));
    if (p.error || p.warning) row.append(el("p", p.error || p.warning, "studio-error"));
    const actions = el("div", undefined, "actions");
    if (p.status === "choose") {
      const grid = el("div", undefined, "studio-covers");
      for (let index = 1; index <= p.covers; index++) {
        const card = el("div"),
          photo = link("", proof("cover-" + index));
        photo.append(image(photo.href, "封面 " + index));
        card.append(
          photo,
          button("选用第 " + index + " 版，制作 HTML", () => act("choose", { cover: index }), "primary"),
        );
        grid.append(card);
      }
      row.append(grid);
      actions.append(
        button("查看内容方案", async () => {
          const res = await api(url("plan"));
          modal("HTML · 内容方案", [el("pre", res.plan, "studio-plan")]);
        }),
      );
    }
    if (p.task) {
      actions.append(
        button(
          "复制" + (web ? " HTML" : " PPTX") + " 制作任务",
          async () => {
            await navigator.clipboard.writeText(
              "请读取并完成 Art Director 工作台的 " +
                p.output_format.toUpperCase() +
                " 任务，按该文件中的路径和阶段交付。\n" +
                p.task,
            );
            toast("任务已复制，可粘贴到 Codex 或 Antigravity。");
          },
          "primary",
        ),
        button("检查并接收", () => act("accept")),
      );
    }
    if (["interrupted", "failed"].includes(p.status) && !(p.task && p.method === "chat"))
      actions.append(button(p.method === "codex" ? "用 Codex 重试" : "重试", () => act("retry")));
    if (p.proof && web) {
      const first = link("", proof("slide-1"));
      first.className = "studio-first";
      const front = image(first.href, "查看首页大图");
      first.append(front);
      row.prepend(first);
    }
    if (ready && web) {
      htmlActions(p, actions, act);
      actions.append(
        link("放映 HTML ↗", url("play"), true),
        link("下载离线 ZIP", url("zip"), false, true),
      );
      const capture = button(p.poster ? "更新动态预览" : "生成动态预览", async () => {
        const label = capture.textContent;
        capture.textContent = "正在提取首页…";
        try {
          await act("render-poster");
          toast("已更新项目封面和预览");
        } finally {
          capture.textContent = label;
        }
      });
      capture.title = "仅对可信的本地演示运行。使用浏览器截取首页，不修改演示文件。";
      actions.append(capture);
    }
    if (ready && !web) {
      actions.append(
        link("下载 PPTX 初稿", url("pptx"), false, true),
        button(
          p.ppt_project && state?.projects?.some((item) => item.id === p.ppt_project)
            ? "查看 PPTX 重设计项目"
            : "进入 PPTX 重设计",
          async () => {
            const r = await act("import-pptx", { style: selected });
            await refresh();
            portfolio.reset();
            setFilter("pptx");
            portfolio.open(r.project);
          },
          "primary",
        ),
      );
    }
    if (p.proof || p.font_preview) {
      actions.append(
        button(p.proof ? "看校样与抽帧" : "看标题试排", () => {
          const nodes = [];
          function add(name, label) {
            const a = link("", proof(name));
            a.append(image(a.href, label));
            nodes.push(el("h3", label), a);
          }
          if (p.font_preview) add("font", "标题字体试排");
          if (p.proof) {
            add("sheet", "全稿终态");
            add("contrast", "低对比投影模拟");
            for (let i = 0; i < p.samples; i++)
              add("sample-" + i, p.sample_labels?.[i] || (i === 0 ? "首页入场" : "第 1 至 2 页转场"));
          }
          modal(p.title + " · 设计校样", nodes);
        }),
      );
    }
    if (p.location) actions.append(button("复制文件路径", () => copy(p.location)));
    row.append(actions);
    if (web && ready)
      row.append(
        el(
          "small",
          p.status === "external" ? "此处直接放映原目录。复制到工作台后可覆盖保存副本、恢复历史、交给 Agent 修改。"
            : "「编辑并保存」可写回工作台。普通放映页只能另存文件。按 E 或 M 后点「导出成品」，可生成单文件放映版。",
          "muted",
        ),
      );
    return row;
  }
  function render() {
    const list = $("#projects");
    list.querySelectorAll(":scope > .studio-row, :scope > .empty").forEach((c) => c.remove());
    list.append(...data.items.map(renderRow));
    portfolio.arrange(filter);
  }
  window.studio = { render, reload, setFilter };
  $("#project-tab").addEventListener("click", reload);
  $("#upload-ppt").addEventListener("click", () => {
    portfolio.reset();
    setFilter("pptx");
  });
  reload();
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && data.items.some(p => p.status === "ready" && p.output_format === "html")) reload();
  });
  setInterval(() => {
    if (!document.hidden && data.items.some((p) => p.status === "running")) reload();
  }, 2500);
  const openNew = () => {
    if (location.hash === "#new" && !document.querySelector("dialog[open]")) $("#studio-launch").click();
  };
  window.addEventListener("hashchange", openNew);
  dialog.addEventListener("close", () => {
    if (location.hash === "#new") history.replaceState(null, "", location.pathname + location.search);
  });
  openNew();
})();
