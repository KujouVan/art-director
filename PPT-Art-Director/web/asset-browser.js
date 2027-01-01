// Both homes use this native dialog. All resource-provided strings are text nodes.
(() => {
  const kinds = {image:"图片", reference:"参考图", font:"字体", motion:"动效", style:"风格"};
  const rights = {reference:"仅供参考", unverified:"许可待确认", restricted:"不可交付", approved:"允许随稿交付"};
  const dialog = document.createElement("dialog");
  dialog.id = "asset-browser";
  dialog.setAttribute("aria-labelledby", "res-title");
  dialog.innerHTML = [
    '<div class="res-top"><h2 id="res-title">资源库</h2>',
    '<button id="res-add" class="res-signal">＋ 登记目录</button>',
    '<button id="res-close" aria-label="关闭资源库">×</button></div>',
    '<div class="res-layout"><div class="res-rail">',
    '<div class="res-caption">资源来源</div><div id="res-sources" role="group" aria-label="按来源筛选"></div>',
    '<div class="res-hint">外部目录只读。原件留在原位，标注保存在本机。</div></div>',
    '<div class="res-main"><div id="res-actions"></div>',
    '<div class="res-tools"><input type="search" id="res-query" aria-label="搜索资源" placeholder="搜索名称、用途或标注" maxlength="120" autocomplete="off">',
    '<select id="res-kind" aria-label="资源类型"><option value="">全部类型</option></select></div>',
    '<div id="res-check" hidden><input id="res-text" aria-label="字体试排文案" placeholder="输入原句检查缺字" maxlength="120"></div>',
    '<div id="res-message" role="status"></div>',
    '<div id="res-grid" role="group" aria-label="资源列表"></div>',
    '<div class="res-pages"><span id="res-count"></span><button id="res-prev" aria-label="上一页资源">←</button>',
    '<span id="res-page"></span><button id="res-next" aria-label="下一页资源">→</button></div></div>',
    '<div id="res-detail" aria-label="资源详情" role="region"></div></div>',
    '<dialog id="res-form" aria-labelledby="res-form-title"><form><h3 id="res-form-title"></h3>',
    '<p id="res-explain"></p><label>本机目录<input id="res-path" placeholder="粘贴文件夹的完整路径" autocomplete="off"></label>',
    '<label>来源名称<input id="res-name" maxlength="60" placeholder="默认使用文件夹名"></label>',
    '<label>目录用途<select id="res-use"><option value="auto">自动识别</option><option value="reference">参考资料（仅参考）</option>',
    '<option value="image">图片素材</option><option value="font">字体</option><option value="style">风格图集</option>',
    '<option value="motion">动效参考</option></select></label><div id="res-error" role="alert"></div>',
    '<div class="res-buttons"><button type="button" id="res-cancel">取消</button><button class="res-signal" id="res-submit"></button></div>',
    '</form></dialog>'
  ].join("");
  document.body.append(dialog);
  const $ = id => dialog.querySelector("#res-" + id);
  const node = (tag, value, cls) => {
    const n = document.createElement(tag);
    if (value != null) n.textContent = value;
    if (cls) n.className = cls;
    return n;
  };
  const button = (label, fn, cls) => {
    const b = node("button", label, cls);
    b.type = "button";
    b.onclick = fn;
    return b;
  };
  Object.entries(kinds).forEach(([id,label]) => $("kind").add(new Option(label,id)));
  let source = "", offset = 0, picked = "", serial = 0, timer, sources = [], mode, selectedSource;
  const limit = 24;
  const drafts = new Map();
  const mobileView = matchMedia("(max-width: 800px)");
  function showActiveSource() {
    if (mobileView.matches && dialog.open && !dialog.classList.contains("res-single"))
      $("sources").querySelector('[aria-pressed="true"]')?.scrollIntoView({block:"nearest",inline:"nearest"});
  }
  mobileView.addEventListener("change", showActiveSource);
  const sourceName = id => sources.find(x => x.id === id)?.name || id;
  const identity = item => ({id:item.id,source:item.source});
  const post = async (action, data) => {
    const r = await fetch("/api/assets/" + action, {
      method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify(data)
    });
    if (r.ok && action === "download") return r;
    const reply = await r.json();
    if (!r.ok) throw Error(reply.error || "资源库暂时不可用");
    return reply;
  };
  function showForm(action, src) {
    mode = action;
    selectedSource = src;
    const names = {add:"登记目录", relocate:"重新定位", remove:"解除登记"};
    $("form-title").textContent = names[action] + (src ? " · " + src.name : "");
    $("explain").textContent = action === "remove" ? "原目录和文件会保留。已放入作品的素材不受影响。"
      : action === "relocate" ? "选择原目录的新位置。相对路径和内容未变的资源会保留标注。"
      : "选择需要检索的文件夹。登记不会移动原件，也不会安装字体。";
    $("form").querySelector("form").reset();
    $("path").parentElement.hidden = action === "remove";
    $("path").required = action !== "remove";
    $("name").parentElement.hidden = $("use").parentElement.hidden = action !== "add";
    $("error").textContent = "";
    $("submit").textContent = names[action];
    $("form").showModal();
    (action === "remove" ? $("cancel") : $("path")).focus();
  }
  $("form").querySelector("form").onsubmit = async ev => {
    ev.preventDefault();
    if ($("submit").disabled) return;
    const body = mode === "add" ? {name:$("name").value,kind:$("use").value} : {source:selectedSource.id};
    if (mode !== "remove") body.path = $("path").value.trim().replace(/^"(.*)"$/, "$1");
    $("submit").disabled = true;
    $("cancel").disabled = true;
    $("error").textContent = "正在核对目录…";
    try {
      const result = await post(mode,body);
      $("form").close();
      $("path").value = "";
      $("query").value = $("kind").value = $("text").value = "";
      await chooseSource(result.id || "");
    } catch (err) { $("error").textContent = err.message; }
    finally { $("submit").disabled = $("cancel").disabled = false; }
  };
  $("cancel").onclick = () => $("form").close();
  $("form").oncancel = event => { if ($("submit").disabled) event.preventDefault(); };
  function chooseSource(id) {
    source = id; offset = 0; picked = "";
    return load();
  }
  function drawRail() {
    const rail = $("sources");
    const list = [{id:"", name:"全部来源", managed:true, available:true}, ...sources];
    rail.replaceChildren();
    for (const src of list) {
      const b = button("", () => chooseSource(src.id));
      b.setAttribute("aria-pressed", String(src.id === source));
      b.append(node("span",src.name));
      if (!src.managed) b.append(node("small",src.available ? String(src.files) : "失联",src.available ? "" : "res-alert"));
      rail.append(b);
    }
    const tools = $("actions");
    tools.replaceChildren();
    const current = sources.find(s => s.id === source);
    if (current && !current.managed) {
      const refresh = button("刷新",async () => {
        refresh.disabled = true;
        try { await post("refresh",{source:current.id}); await load(); }
        catch (e) { $("message").textContent = e.message; }
        finally { refresh.disabled = false; }
      });
      tools.append(node("strong",current.name),refresh,
        button("重新定位",() => showForm("relocate",current)),
        button("解除登记",() => showForm("remove",current)));
      if (Object.values(current.issues).some(Boolean))
        tools.append(node("small","已跳过链接或无法读取的文件","res-alert"));
    }
    showActiveSource();
  }
  function visual(r) {
    if (!r.preview) return node("span",kinds[r.type],"res-symbol res-"+r.type);
    const image = new Image();
    image.alt = "";
    image.loading = "lazy";
    image.decoding = "async";
    image.onerror = () => image.replaceWith(node("span","预览不可用","res-symbol"));
    const sample = r.type === "font" ? "?text="+encodeURIComponent($("text").value) : "";
    image.src = "/api/assets/preview/" + r.source + "/" + r.id + sample;
    return image;
  }
  const variants = r => [r,...(r.alternatives || [])];
  function focusCard(card, row, item, mobile) {
    picked = item.id;
    for (const b of $("grid").children) b.setAttribute("aria-pressed", String(b === card));
    const panel = $("detail");
    panel.replaceChildren();
    const back = button("← 返回资源",() => {
      dialog.classList.remove("res-single");
      card.focus();
    },"res-back");
    panel.append(back,visual(item),node("h3",item.name));
    const group = variants(row);
    if (group.length > 1) {
      const select = node("select");
      select.setAttribute("aria-label", "切换同一内容的来源");
      group.forEach((v,i) => select.add(new Option(sourceName(v.source) + " · " + rights[v.permission], String(i))));
      select.value = String(group.indexOf(item));
      select.onchange = () => {
        focusCard(card, row, group[Number(select.value)],mobile);
        panel.querySelector("select").focus();
      };
      panel.append(select);
    } else panel.append(node("div",sourceName(item.source)+" · "+kinds[item.type],"res-meta"));
    panel.append(node("strong",rights[item.permission],"res-rights"));
    if (item.review) panel.append(node("p",{
      renamed:"同源文件可能改过名。已找回原标注，请复核后保存。许可需重新确认。",
      changed:"同名文件内容已换，原标注已保留。请重新核对许可。",
      ambiguous:"同一内容有多份旧标注，请核对后重新标注。"
    }[item.review],"res-alert"));
    if (item.type === "font") {
      panel.append(node("p",(item.installed ? "系统已安装" : "系统未安装") + " · 字重 " + item.weight));
      if (item.covered != null) panel.append(node("p",item.covered ? "原句无缺字" : "缺字  "+item.missing, item.covered ? "" : "res-alert"));
    }
    if (item.detail) panel.append(node("p",item.detail,"res-notes"));
    const predefined = item.tags.filter(x => !item.local_tags.includes(x));
    if (predefined.length) panel.append(node("p",predefined.join("  ·  "),"res-notes"));
    const tags = node("input"), note = node("textarea"), permissions = node("input");
    const field = (label, input) => { const el = node("label",label); el.append(input); return el; };
    tags.placeholder = "用逗号分隔";
    const draft = drafts.get(item.id);
    tags.value = draft?.tags ?? item.local_tags.join("，");
    note.rows = 2;
    note.maxLength = 500;
    note.value = draft?.note ?? item.note;
    panel.append(field("本地标签",tags),field("本地笔记",note));
    const canUse = ["unverified","approved"].includes(item.permission);
    permissions.type = "checkbox";
    permissions.checked = item.permission === "approved";
    if (canUse) {
      const label = node("label",null,"res-allow");
      label.append(permissions,"我已核对许可，允许此文件随稿交付");
      panel.append(label);
    }
    const message = node("p",draft ? "本次查看有未保存的标注" : "","res-meta");
    const remember = () => {
      drafts.set(item.id,{tags:tags.value,note:note.value});
      message.textContent = "标注尚未保存";
    };
    tags.oninput = note.oninput = remember;
    message.setAttribute("role","status");
    const buttons = node("div",null,"res-buttons");
    const save = button("保存标注", async () => {
      save.disabled = true;
      try {
        await post("label",{...identity(item), tags:tags.value.split(/[,，]/).map(x => x.trim()).filter(Boolean),
            note:note.value, ...(canUse ? {approved:permissions.checked} : {})});
        drafts.delete(item.id);
        await load();
        $("message").textContent = "已保存到本机，原文件未改动。";
      } catch (e) { message.textContent=e.message; }
      finally { save.disabled=false; }
    },"res-signal");
    buttons.append(save,button("复制编号",async () => {
      try {
        await navigator.clipboard.writeText(item.source+" "+item.id);
        message.textContent = "已复制来源与资源编号";
      } catch { message.textContent = item.source+" "+item.id; }
    }));
    if (item.permission === "approved") buttons.append(button("取用文件",async () => {
      try {
        const r = await post("download",identity(item));
        const link = node("a");
        link.href = URL.createObjectURL(await r.blob());
        link.download = r.headers.get("Content-Disposition").split('"')[1];
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href),10000);
      } catch (e) { message.textContent=e.message; }
    }));
    panel.append(buttons,message);
    panel.scrollTop = 0;
    if (mobile && window.innerWidth<=800) {
      dialog.classList.add("res-single");
      back.focus();
    }
  }

  function render(result) {
    sources = result.sources;
    drawRail();
    const grid = $("grid");
    grid.replaceChildren();
    const current = sources.find(s => s.id === source);
    $("message").textContent = current?.available === false ? "来源已失联。请连接设备后刷新，或重新定位目录。" :
      current?.stale ? "检测到 " + current.stale + " 个文件变更或失联，请刷新。标注已保留。" : "";
    $("count").textContent = result.total + " 项" + (result.records > result.total ? " · "+result.records+" 条来源记录" : "");
    $("page").textContent = (result.total ? 1+offset/limit : 0)+" / "+Math.ceil(result.total/limit);
    $("prev").disabled = !offset;
    $("next").disabled = offset + limit >= result.total;
    if (!result.items.length) {
      dialog.classList.remove("res-single");
      grid.append(node("p",current?.available===false ? "登记和标注已保留。" :
        $("query").value || $("kind").value ? "没有匹配的资源，试试更换关键词或类型。" :
        "这里还没有资源。可登记本机目录，或刷新已有来源。","res-empty"));
      $("detail").replaceChildren(node("p","选择资源查看来源和使用许可。","res-meta"));
      return;
    }
    let selection;
    result.items.forEach(row => {
      const card = button("",() => focusCard(card,row,row,true),"res-card");
      card.append(visual(row),node("strong",row.name),node("small",row.copies>1 ?
        row.copies+" 条来源记录" : sourceName(row.source) + " · " +rights[row.permission]));
      card.title = row.name;
      grid.append(card);
      const chosen = variants(row).find(r => r.id===picked);
      if (chosen || !selection) selection=[card,row,chosen || row];
    });
    focusCard(...selection, false);
  }
  async function load() {
    clearTimeout(timer);
    const ticket = ++serial;
    $("check").hidden = $("kind").value !== "font";
    $("message").dataset.busy = "true";
    $("message").textContent = "正在查询…";
    try {
      const data = await post("search", {source, offset, limit, group:true, kind:$("kind").value,
        query:$("query").value, text:$("check").hidden ? "" : $("text").value});
      if (ticket !== serial) return;
      $("message").dataset.busy = "false";
      if (offset && !data.items.length) { offset = 0; return load(); }
      render(data);
    } catch(e) {
      if (ticket === serial) {
        $("message").dataset.busy = "false";
        $("message").textContent = e.message;
        $("grid").replaceChildren();
        $("detail").replaceChildren();
      }
    }
  }
  for (const id of ["query","text"]) {
    $(id).oninput = () => { ++serial; offset = 0; clearTimeout(timer); timer = setTimeout(load,220); };
  }
  $("kind").onchange = () => { offset=0; load(); };
  $("prev").onclick = () => {offset=Math.max(0,offset-limit); load();};
  $("next").onclick = () => {offset+=limit; load();};
  $("add").onclick = () => showForm("add");
  $("close").onclick = () => dialog.close();
  dialog.onclose = () => {
    ++serial;
    clearTimeout(timer);
    dialog.classList.remove("res-single");
    $("path").value = "";
  };
  document.getElementById("asset-tab").onclick = () => {
    if (dialog.open) return;
    dialog.showModal();
    $("query").focus();
    load();
  };
  function openFromLink() {
    if (location.hash !== "#resources") return;
    history.replaceState(null, "", location.pathname + location.search);
    document.getElementById("asset-tab").click();
  }
  window.addEventListener("hashchange", openFromLink);
  window.addEventListener("load", openFromLink, {once:true});
})();
