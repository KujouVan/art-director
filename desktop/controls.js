// Evaluated only in the active WebView. Never add markup to the saved project.
(() => {
  const e = window.editor, p = window.ClickPresenter, stage = document.querySelector("deck-stage");
  if (!stage || !p?.motion || !e?.controls?.save?.title?.includes("写回当前工程")) return false;
  const motion = p.motion;
  // Keep the original project HTML, its export serializer and the browser UI unchanged.
  const shell = new CSSStyleSheet();
  shell.replaceSync(`
    #editToggle[data-html-deck-editor-ui], .edit-hotzone[data-html-deck-editor-ui],
    #editorShell .save-action-group, #editorShell #publishBtn,
    #dadStudio #dmSave, #dadStudio #dmPublish {display:none!important}
    #dadStudio {--hot:#79d4ff;--ground:#141d26;--edge:#2b3945}
    #dadStudio .dm-top {background:var(--ground)}
    #editorShell #exitEditBtn {margin-left:auto}
  `);
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, shell];
  function mode() {
    return motion.active ? "motion" : e.isActive ? "edit" : "preview";
  }
  function switchTo(next) {
    if (mode() === next) return;
    if (motion.active) motion.close();
    if (e.isActive) e.toggleEditMode(false);
    if (next === "edit") e.toggleEditMode(true);
    if (next === "motion") motion.open();
  }
  function state() {
    const {currentIndex, totalSlides} = p.getStats();
    return {mode:mode(), index:currentIndex, count:totalSlides,
      dirty:e.hasUnsavedChanges(), busy:!!(e.savingHtml || e.publishing)};
  }
  function commitField() {
    if (document.activeElement?.matches('input,textarea,[contenteditable]')) document.activeElement.blur();
  }
  function command(key) {
    if (state().busy) return;
    commitField();
    switch (key) {
      case "edit": case "preview": case "motion": switchTo(key); break;
      case "next": case "prev": {
        const to = stage.index + (key === "next" ? 1 : -1);
        if (to < 0 || to >= p.getStats().totalSlides) return;
        if (motion.active) motion.seek(to + 1, 0, 0);
        else stage.goTo(to);
        break;
      }
      case "fullscreen": switchTo("preview"); p.toggleFullscreen(); break;
      case "save": e.exportHtml(false); break;
      case "export": e.exportStandalone(); break;
    }
  }
  window.addEventListener("keydown", event => {
    if (mode() === "preview" && (event.ctrlKey || event.metaKey) &&
        event.key.toLowerCase() === "s" && !event.isComposing && !event.altKey) {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (!event.repeat && !state().busy) e.exportHtml(event.shiftKey);
      return;
    }
    if (event.key === "Escape" && document.fullscreenElement) {
      event.preventDefault();
      event.stopImmediatePropagation();
      document.exitFullscreen();
    }
  }, true);
  window.m4Desktop = {state, command, commitField};
  switchTo("edit");
  return true;
})()
