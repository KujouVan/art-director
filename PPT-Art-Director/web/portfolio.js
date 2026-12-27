/* The shelf is a summary. Each project keeps its original editor and action handlers. */
window.portfolio = (() => {
  const list = $("#projects"), panel = $("#project-panel"), search = $("#folio-query"), order = $("#folio-order");
  const filters = [...document.querySelectorAll("#studio-filter button")];
  const layouts = [...document.querySelectorAll(".folio-views button")];
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  let format = "all", active = null, offset = 0, stopReel = null, openMenu = null;
  // Both project views subscribe to the same rows and invoke the same guarded commands.
  const listeners = new Set(), summaries = new WeakMap();
  let revision = 0, snapshot = {items: [], layout: "grid", format, revision, studioReady:false, pptReady:false};
  function subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }
  function publish(changes) {
    snapshot = {...snapshot, ...changes};
    listeners.forEach(fn => fn());
  }
  function loaded(source, error = "") {
    const failed = source + "Error", ready = source + "Ready";
    if (!snapshot[ready] || snapshot[failed] !== error) publish({[ready]:true, [failed]:error});
  }
  const icon = (paths) => {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    const shape = document.createElementNS(svg.namespaceURI, "path");
    shape.setAttribute("d", paths);
    svg.append(shape);
    return svg;
  };
  const stop = () => {
    stopReel?.();
    if (openMenu?.matches(":popover-open")) openMenu.hidePopover();
  };

  // A single silent contact sheet is decoded on intent. No running decks in the grid.
  function bindReel(target, url) {
    let cancel;
    const start = () => {
      if (reduce.matches || document.hidden || openMenu?.matches(":popover-open") ||
          document.querySelector('#ad-root [role="menu"],dialog[open]')) return;
      stopReel?.();
      let frame, end, stopped = false;
      const strip = new Image();
      strip.alt = "";
      strip.className = "folio-reel";
      const delay = setTimeout(async () => {
        strip.src = url;
        try { await strip.decode(); } catch { return; }
        if (stopped || !target.isConnected || !target.offsetWidth) return;
        target.append(strip);
        target.classList.add("previewing");
        const begin = performance.now();
        const paint = (now) => {
          if (stopped) return;
          if (!target.isConnected || now - begin >= 2000) {
            strip.classList.add("finished");
            end = setTimeout(cancel, 180);
            return;
          }
          const n = Math.max(0, Math.floor((now - begin) * 24 / 2000));
          strip.style.transform = "translate(" + (-100 * (n % 6) / 6) + "%," + (-100 * Math.floor(n / 6) / 4) + "%)";
          frame = requestAnimationFrame(paint);
        };
        paint(begin);
      }, 230);
      cancel = stopReel = () => {
        stopped = true;
        clearTimeout(delay);
        clearTimeout(end);
        cancelAnimationFrame(frame);
        strip.remove();
        target.classList.remove("previewing");
        if (stopReel === cancel) stopReel = null;
      };
    };
    const events = new AbortController();
    const listen = (type, fn) => target.addEventListener(type, fn, {signal:events.signal});
    listen("pointerenter", e => { if (e.pointerType === "mouse") start(); });
    listen("pointerleave", () => cancel?.());
    listen("focus", () => { if (target.matches(":focus-visible")) start(); });
    listen("blur", () => cancel?.());
    return () => { events.abort(); cancel?.(); };
  }

  function open(id) {
    const card = items().find(c => c.dataset.pid === id);
    if (!card) return;
    stop();
    if (!active) offset = window.scrollY;
    active = id;
    card.hidden = false;
    panel.classList.add("inspecting");
    for (const c of items()) c.classList.toggle("selected-project", c === card);
    window.scrollTo(0, 0);
    card.querySelector(".folio-back").focus({preventScroll:true});
  }
  function close(restore = true) {
    if (!active) return;
    const card = list.querySelector(".selected-project");
    active = null;
    panel.classList.remove("inspecting");
    card?.classList.remove("selected-project");
    if (card) card.hidden = (format !== "all" && format !== card.dataset.outputFormat) ||
      !card.dataset.search.includes(search.value.trim().toLowerCase());
    if (restore) {
      window.scrollTo(0, offset);
      const source = card && document.getElementById("ad-open-" + card.dataset.pid);
      const fallback = document.querySelector("#ad-root .ad-search input");
      (source?.offsetWidth ? source : fallback?.offsetWidth ? fallback : card?.querySelector(".folio-title"))
        ?.focus({preventScroll:true});
    }
  }
  function reset() {
    close(false);
    search.value = "";
    order.value = "latest";
    revision++;
  }

  function projectCommands(details) {
    const commands = [...details.querySelectorAll(":scope > .actions > :is(a, button)")]
      .filter(node => !node.matches("a.primary"));
    const remove = details.querySelector(":scope > .project-menu > button");
    if (remove) commands.push(remove);
    return commands.map(node => ({
      get label() { return node.textContent; },
      get disabled() { return !!node.disabled; },
      hint: node.title || (node === remove ? "确认后移至工作台回收目录" : ""),
      danger: node === remove,
      run: () => { if (node.isConnected && !node.disabled) node.click(); },
    }));
  }

  function menuFor(card, commands, title) {
    const trigger = el("button", undefined, "folio-more");
    trigger.title = "更多操作";
    trigger.setAttribute("aria-label", title + "，更多操作");
    trigger.append(icon("M4 11.9h.1M12 11.9h.1M20 11.9h.1"));
    const pop = el("div", undefined, "folio-menu");
    pop.popover = "auto";
    pop.id = "menu-" + card.dataset.pid;
    trigger.setAttribute("popovertarget", pop.id);
    trigger.setAttribute("aria-expanded","false");
    const inspect = el("button", "项目详情");
    inspect.onclick = () => open(card.dataset.pid);
    pop.append(inspect);
    for (const action of commands) {
      const cmd = el("button", action.label, action.danger ? "folio-trash" : undefined);
      if (action.danger) cmd.prepend(icon("M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7"));
      cmd.onclick = action.run;
      cmd.disabled = action.disabled;
      cmd.title = action.hint;
      pop.append(cmd);
    }
    pop.onclick = () => { if (pop.matches(":popover-open")) pop.hidePopover(); };
    pop.addEventListener("beforetoggle", e => {
      const show = e.newState === "open";
      trigger.setAttribute("aria-expanded", String(show));
      if (show) {
        stopReel?.();
        openMenu = pop;
      } else if (openMenu === pop) openMenu = null;
    });
    pop.addEventListener("toggle", () => {
      if (!pop.matches(":popover-open")) return;
      const box = trigger.getBoundingClientRect();
      pop.style.left = Math.max(8, box.right - pop.offsetWidth) + "px";
      const top = box.bottom + pop.offsetHeight + 12 < innerHeight ?
        box.bottom + 5 : box.top - pop.offsetHeight - 5;
      pop.style.top = Math.max(8, top) + "px";
    });
    return [trigger, pop];
  }

  function decorate(card) {
    if (card.classList.contains("folio-item")) return;
    const data = card.dataset;
    const rawName = card.querySelector("h2").textContent;
    const title = data.caption || rawName.replace(/[.]pptx$/i, "") || rawName;
    data.search = (rawName + " " + title).toLowerCase();
    const html = data.outputFormat === "html";
    const body = el("div", undefined, "folio-data");
    body.append(...card.childNodes);
    const back = el("button", "返回项目", "folio-back");
    back.prepend(icon("M21 12H3m8-8-8 8 8 8"));
    back.onclick = () => close();
    const face = el("div", undefined, "folio-face");
    const cover = el(data.play ? "a" : "button", undefined, "folio-cover");
    if (data.play) {
      cover.href = data.play;
      cover.target = "_blank";
      cover.rel = "noopener";
    } else cover.onclick = () => open(data.pid);
    cover.setAttribute("aria-label", (data.play ? "放映 " : "打开项目 ") + title);
    cover.title = data.play ? "放映 · 按 E 编辑内容，按 M 调整动效" : "打开项目详情";
    const placeholder = el("span", title, "folio-placeholder");
    cover.append(placeholder);
    if (data.cover) {
      const img = new Image();
      img.className = "folio-still";
      img.alt = "";
      img.loading = "lazy";
      img.decoding = "async";
      img.onload = () => placeholder.remove();
      img.onerror = () => img.remove();
      img.src = data.cover;
      cover.append(img);
    }
    if (data.reel) bindReel(cover, data.reel);
    if (data.play) {
      const play = el("span", "放映", "folio-play");
      play.prepend(icon("M7 4v16l13-8Z"));
      cover.append(play);
    }
    const name = el("button", title, "folio-title");
    if (data.caption) {
      const h2 = body.querySelector("h2");
      h2.textContent = title;
      h2.append(el("small", rawName));
    }
    name.title = title + (data.caption ? "（" + rawName + "）" : "") + " · 查看详情";
    name.onclick = () => open(data.pid);
    const meta = el("div", undefined, "folio-meta");
    const format = el("span", data.outputFormat.toUpperCase(), "folio-type");
    format.prepend(icon(html ? "M7 6 1 12l6 6M17 6l6 6-6 6M14 3l-4 18" :
      "M2 3h20v14H2zM12 17v4m-4 0h8"));
    meta.append(format);
    if (+data.pages) meta.append(el("span", data.pages + " 页"));
    const date = new Date(Number(data.updated) * 1000);
    if (Number(data.updated) && !isNaN(date)) {
      const stamp = el("time", [date.getFullYear(),date.getMonth()+1,date.getDate()]
        .map(n => String(n).padStart(2, "0")).join("."));
      stamp.dateTime = date.toISOString();
      stamp.title = "更新于 " + date.toLocaleString();
      meta.append(stamp);
    }
    if (!data.play || body.querySelector(".studio-error")) {
      const status = el("span", body.querySelector(".studio-error") ? "查看提示" : data.status, "folio-stage");
      cover.append(status);
    }
    const commands = projectCommands(body);
    summaries.set(card, {
      id:data.pid, title, rawName, format:data.outputFormat, updated:Number(data.updated) || 0,
      pages:Number(data.pages) || 0, status:data.status, warning:!!body.querySelector(".studio-error"),
      cover:data.cover, reel:data.reel, play:data.play, commands,
    });
    face.append(cover, name, meta, ...menuFor(card, commands, title));
    card.classList.add("folio-item");
    card.append(face, back, body);
  }

  const items = () => [...list.querySelectorAll(":scope > article")];
  function arrange(selectedFormat = format) {
    stop();
    format = selectedFormat;
    list.querySelector(".studio-empty")?.remove();
    const cards = items();
    cards.forEach(decorate);
    if (active && !cards.some(c => c.dataset.pid === active)) close(false);
    const query = search.value.trim().toLowerCase();
    const counts = {all:0, html:0, pptx:0};
    for (const card of cards) {
      const matches = card.dataset.search.includes(query);
      if (matches) { counts.all++; counts[card.dataset.outputFormat]++; }
      card.hidden = active !== card.dataset.pid && (!matches || (format !== "all" && format !== card.dataset.outputFormat));
      card.classList.toggle("selected-project", active === card.dataset.pid);
    }
    for (const b of filters) b.querySelector("span").textContent = counts[b.dataset.format];
    cards.sort((a,b) => order.value === "name" ?
      a.querySelector(".folio-title").textContent.localeCompare(b.querySelector(".folio-title").textContent, "zh-CN", {numeric:true}) :
      (Number(b.dataset.updated) - Number(a.dataset.updated)) * (order.value === "oldest" ? -1 : 1));
    cards.forEach((card,i) => {
      if (list.children[i] !== card) list.insertBefore(card, list.children[i] || null);
    });
    if (!counts[format]) {
      const empty = el("div", undefined, "empty studio-empty");
      empty.append(el("h2", query ? "没有找到匹配的项目" : "还没有这类项目"));
      const clear = el("button", query ? "清空搜索" : "新建项目");
      clear.onclick = () => {
        if (!query) return $("#studio-launch").click();
        search.value = "";
        arrange();
        search.focus();
      };
      empty.append(clear);
      list.append(empty);
    }
    const info = $("#studio-info");
    if (!info.classList.contains("error")) info.textContent = counts[format] + " 个项目";
    const host = $("#host-status");
    publish({items:cards.map(c => summaries.get(c)), format, revision,
      host:host.textContent, connected:host.classList.contains("connected"), detail:host.title});
    if (state && !snapshot.pptReady) loaded("ppt");
  }
  function changeLayout(value) {
    stop();
    list.dataset.layout = value === "list" ? "list" : "grid";
    for (const b of layouts) b.setAttribute("aria-pressed", String(b.dataset.layout === list.dataset.layout));
    try { localStorage.setItem("art-director.layout",list.dataset.layout); } catch {}
    publish({layout:list.dataset.layout});
  }
  try { changeLayout(localStorage.getItem("art-director.layout")); } catch {}
  layouts.forEach(b => b.onclick = () => changeLayout(b.dataset.layout));
  order.onchange = search.oninput = () => arrange();
  document.addEventListener("visibilitychange", stop);
  reduce.addEventListener("change", stop);
  window.addEventListener("resize", stop);
  window.addEventListener("scroll", () => {
    if (openMenu?.matches(":popover-open")) openMenu.hidePopover();
  }, {passive:true});
  document.addEventListener("keydown", e => {
    if (active && !panel.hidden && e.key === "Escape" &&
        !document.querySelector('dialog[open],:popover-open,#ad-root [role="menu"]')) close();
  });
  $("#project-tab").addEventListener("click", () => close(false));
  return {arrange, stop, open, close, reset, changeLayout, bindReel, subscribe, loaded, read:() => snapshot};
})();
