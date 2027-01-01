// Runs only in the workbench's top-level document. The project WebView has no
// web message channel. Never hand an editor URL to an OS URL handler.
((home, settings, css) => {
  if (top !== self || location.origin + "/" !== home || location.pathname !== "/") return;
  const send = payload => chrome.webview.postMessage(payload);
  for (const [key, value] of Object.entries(settings)) {
    if (value != null) localStorage.setItem("art-director." + key, value);
  }
  const root = () => document.getElementById("ad-root");
  const dark = () => root()?.dataset.theme === "dark";
  const entry = key => portfolio.read().items.find(item => item.id === key);
  const row = key => document.querySelector('#projects > article[data-pid="' + key + '"]');
  const revision = key => Number(row(key)?.querySelector(".muted")?.textContent.match(/第 (\d+) 版/)?.[1] || 0);
  let pending = false, focusKey = "", offset = 0, source, wasDetail;
  let refreshing = new Set();
  const mode = () => send({action:"theme", dark:dark()});
  const playPath = /^\/api\/studio\/play\/([wd]-[a-f0-9]{16})$/;
  const editPath = /^\/(w-[a-f0-9]{16})\/index\.html$/;
  function open(action, id, url, title, version) {
    if (pending) return;
    pending = true;
    offset = window.scrollY;
    source = document.activeElement;
    focusKey = id;
    wasDetail = document.querySelector("#project-panel").classList.contains("inspecting");
    portfolio.stop();
    document.documentElement.classList.add("m4-opening");
    send({action, id, url, title, revision:version, dark:dark()});
  }
  document.addEventListener("click", event => {
    const a = event.target.closest?.("a[href]");
    if (!a || a.hasAttribute("download")) return;
    const url = new URL(a.href);
    const play = url.origin === location.origin && playPath.exec(url.pathname);
    const edit = a.closest("#editor[open]") && editPath.exec(url.pathname);
    const study = url.origin === location.origin && url.pathname === "/api/studio/atlas/sonar";
    if (play || study || edit) {
      event.preventDefault();
      const key = study ? "w-0000000000000401" : (play || edit)[1];
      const item = entry(key);
      if (!item?.play) return toast("未找到这份项目，请刷新项目库。");
      if (edit) {
        const header = document.querySelector("#editor").textContent;
        const version = Number(header.match(/编辑第 (\d+) 版/)?.[1]);
        open("edit", key, url.href, item.title, version || revision(key));
      } else {
        open("play", key, new URL(item.play, location.href).href, item.title, revision(key));
      }
    } else if (a.target === "_blank" && url.origin === location.origin) {
      event.preventDefault();
      // Artwork and proof links stay inside the workspace without navigating
      // the privileged document to arbitrary HTML.
      if (/^\/api\/studio\/(proof|candidate|task-proof)\//.test(url.pathname) ||
          /\.(?:png|webp|jpe?g|gif)$/i.test(url.pathname)) {
        const viewer=document.createElement("dialog"), image=document.createElement("img");
        const close=document.createElement("button");
        image.src=url.href;
        image.alt=a.textContent;
        image.style.cssText="display:block;max-width:85vw;max-height:78vh;object-fit:contain";
        close.textContent="关闭";
        close.onclick=()=>viewer.close();
        viewer.onclose=()=>viewer.remove();
        viewer.append(close,image);
        document.body.append(viewer);
        viewer.showModal();
      } else toast("这项演示未随当前工作区提供。");
    }
  }, true);

  async function poster(id) {
    if (refreshing.has(id)) return;
    refreshing.add(id);
    try {
      const res = await fetch("/api/studio/render-poster", {method:"POST",
        headers:{"Content-Type":"application/json"},body:JSON.stringify({id})});
      if (!res.ok) throw Error();
      await studio.reload();
    } catch {
      toast("已保存项目。封面暂未更新，可在项目详情里重新生成。");
    } finally { refreshing.delete(id); }
  }
  async function resume(saved, error) {
    pending = false;
    document.documentElement.classList.remove("m4-opening");
    if (error) { toast(error); return; }
    if (wasDetail) portfolio.close();
    await studio.reload();
    const item = entry(focusKey);
    if (saved && item) {
      if (!item.cover) poster(focusKey);
      toast("《" + item.title + "》已保存" + (revision(focusKey) ? "至第 " + revision(focusKey) + " 版" : ""));
    }
    const target = !wasDetail && source?.isConnected && source.offsetWidth ? source :
      document.getElementById("ad-open-" + focusKey);
    target?.focus({preventScroll:true});
    if (!wasDetail) window.scrollTo(0, offset);
    source = null;
  }
  function theme(value) {
    if (dark() !== value) document.querySelector(".ad-theme")?.click();
  }
  window.m4Library = {resume, theme, revision, updating:id=>refreshing.has(id)};
  addEventListener("DOMContentLoaded", () => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(css);
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
    if (root()) new MutationObserver(mode).observe(root(),{attributeFilter:["data-theme"]});
    // Keep the project cards' accessible actions consistent with read-only play.
    function labels(){
      for(const a of document.querySelectorAll('a[href^="/api/studio/play/"][title*="按 E"]'))
        a.title="只读放映。修改项目请使用「编辑并保存」。";
    }
    function bind() {
      labels();
      const actions = document.querySelector(".ad-hero-actions");
      const play = actions?.querySelector("a.ad-play");
      const key = play && playPath.exec(play.pathname)?.[1];
      const action = key && entry(key)?.commands.find(item=>item.label === "编辑并保存");
      let edit = actions?.querySelector(".m4-edit");
      if (action) {
        if (!edit) {
          edit = document.createElement("button");
          edit.className = "m4-edit";
          edit.innerHTML = '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 16 17 3a2 2 0 0 1 3 3L7 19l-5 2 2-5Zm11-11 4 4M13 21h9"/></svg>编辑并保存';
          play.after(edit);
        }
        edit.disabled = action.disabled;
        edit.onclick = action.run;
      } else edit?.remove();
      for (const tile of document.querySelectorAll('.ad-tile[data-kind=html]')) {
        const v = revision(tile.dataset.key);
        if (v>1) tile.dataset.m4Version = 'v' + v;
        else delete tile.dataset.m4Version;
      }
    }
    const watch = new MutationObserver(bind);
    if (root()) watch.observe(root(),{subtree:true,childList:true,attributes:true,attributeFilter:["href"]});
    bind();
    mode();
  }, {once:true});
})
