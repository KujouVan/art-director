// Only appended to the editor script on the read-only preview origin.
// Older bundled editors would mark even a download as a successful write.
;(() => {
  addEventListener("load", () => {
    const editor = window.editor;
    if (!editor?.buildExportHtml || !editor.downloadText || !editor.saveDraft || !editor.controls?.save) return;
    const message = "放映预览仅可下载 HTML 副本。需要写回时，请从工作台选择「编辑并保存」。";
    const help = editor.controls.saveHelpModal?.querySelector(".editor-help-body p");
    if (help) help.textContent = message;
    editor.controls.save.title = message;
    editor.exportHtml = async () => {
      if (editor.savingHtml) return;
      try {
        editor.saveDraft(false);
        editor.downloadText(editor.buildExportHtml(), "index.html", "text/html;charset=utf-8");
        const text = "已请求下载 HTML 副本，未写回工作台。";
        editor.toastMessage(text + "请将副本与配套素材一起保存。");
        setTimeout(() => {
          const label = document.getElementById("dmDraft");
          if (label) label.textContent = text;
        }, 0);
        return "downloaded";
      } catch (error) {
        editor.toastMessage("保存副本失败。" + error.message);
        return "failed";
      }
    };
  }, {once:true});
})();
