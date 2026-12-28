// This bridge is present only on the temporary editing origin. It also supports
// existing E/M runtimes, without modifying their files or the exported deck.
(() => {
  const script = document.currentScript;
  let base = script.dataset.studioBase;
  script.remove();
  const key = "studio-edit:" + location.pathname;
  let token = /^#edit=([\w-]+)$/.exec(location.hash)?.[1];
  if (token) history.replaceState(null, "", location.pathname);
  try {
    if (token) sessionStorage.setItem(key, token);
    else token = sessionStorage.getItem(key);
  } catch {}
  if (!token) return;
  const headers = { "X-Studio-Session": token };
  const ping = path => fetch(path, { method: "POST", headers, keepalive: true }).catch(() => {});
  ping("/active");
  const heartbeat = setInterval(() => ping("/active"), 60000);
  addEventListener("pagehide", () => {
    clearInterval(heartbeat);
    ping("/leave");
  });

  // Older runtimes call exportHtml() without forwarding the modifier.
  let copyKey = false;
  addEventListener("keydown", event => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
      copyKey = event.shiftKey;
      setTimeout(() => { copyKey = false; }, 0);
    }
  }, true);

  function install(editor) {
    const report = text => {
      editor.toastMessage(text);
      if (window.ClickPresenter?.motion?.active) {
        // M refreshes the history status after the promise resolves.
        setTimeout(() => {
          const label = document.getElementById("dmDraft");
          if (label) label.textContent = text;
        }, 0);
      }
    };
    editor.controls.save.title = "写回当前工程 (Ctrl+S) · 另存完整 ZIP 副本 (Ctrl+Shift+S)";
    const help = editor.controls.saveHelpModal?.querySelector(".editor-help-body p");
    if (help) help.textContent = "Ctrl+S 写回工作台当前稿，修改前的版本可在项目历史中恢复。Ctrl+Shift+S 另存可编辑的工程 ZIP，原稿保持不变。";
    editor.exportHtml = async (saveAs = false) => {
      if (editor.savingHtml) return;
      const copy = saveAs || copyKey;
      editor.savingHtml = true;
      editor.controls.save.disabled = true;
      let html;
      try {
        // M temporarily releases its preview. Capture synchronously, before
        // the first await, and keep this checkpoint if editing continues.
        editor.saveDraft(false);
        const entry = editor.undoStack[editor.historyIndex];
        let fingerprint;
        html = editor.buildExportHtml(stage => {
          if (stage) fingerprint = editor.stageFingerprint(stage.cloneNode(true));
        });
        const response = await fetch(copy ? "/copy" : "/save", {
          method: "POST",
          headers: { ...headers, "X-Studio-Base": base, "Content-Type": "text/html;charset=utf-8" },
          body: html
        });
        if (!response.ok) throw Error((await response.json()).error);
        if (copy) {
          editor.downloadBlob(await response.blob(), "HTML-project.zip");
          report("已请求下载工程 ZIP 副本，未写回原稿");
          return "copy";
        }
        const result = await response.json();
        if (!result.base || !result.revision) throw Error("工作台未确认新版本");
        base = result.base;
        editor.markSourceSaved(entry, fingerprint);
        report(`已写回第 ${result.revision} 版${editor.hasUnsavedChanges() ? "，仍有修改待保存" : ""}`);
        return "written";
      } catch (error) {
        if (copy && html && confirm("无法打包完整工程。要先下载单独的 HTML 副本吗？请保留匹配的素材和运行时。")) {
          editor.downloadHtml(html, true);
          report("已请求下载 HTML 副本，未写回原稿");
          return "downloaded";
        }
        report("保存失败。" + (error.message || "请检查工作台连接，或按 Ctrl+Shift+S 另存"));
        return "failed";
      } finally {
        editor.savingHtml = false;
        editor.controls.save.disabled = false;
        editor.updateHistoryButtons();
      }
    };
    if (!editor.isActive) editor.toggleEditMode(true);
    report("正在编辑工作台工程。Ctrl+S 写回，Ctrl+Shift+S 另存 ZIP");
  }

  addEventListener("load", () => {
    let tries = 0;
    const attach = () => {
      const editor = window.editor;
      if (editor?.controls?.save && editor.markSourceSaved && editor.buildExportHtml) install(editor);
      else if (++tries < 100) setTimeout(attach, 50);
      else alert("未能接入此工程的编辑器，请返回工作台。原稿未改动。");
    };
    attach();
  }, { once: true });
})();
