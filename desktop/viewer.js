// Only in the read-only view. Install the shortcut guard before the deck loads.
(() => {
  if (top !== self) return;
  function shield(e) {
    const key = e.key.toLowerCase();
    if (key === "escape" && document.fullscreenElement) {
      e.preventDefault();
      e.stopImmediatePropagation();
      document.exitFullscreen();
    } else if (key === "e" || key === "m" || ((e.ctrlKey || e.metaKey) && key === "s")) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  }
  for (const type of ["keydown","keyup"]) window.addEventListener(type, shield, true);
  const rules = new CSSStyleSheet();
  // The native toolbar handles navigation. Expose only the temporary pen
  // inside the deck's HUD, including when the native toolbar is fullscreen-hidden.
  rules.replaceSync(`
    [data-html-deck-editor-ui]:not(.dad-hud:has(> .dad-ink-tool), .dad-ink-layer),
    .dad-hud > :not(.dad-ink-tool), #dadStudio, #editToggle {display:none!important}
  `);
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, rules];
  const stage = () => document.querySelector("deck-stage");
  const stats = () => window.ClickPresenter?.getStats?.();
  function state(){
    const info = stats();
    return {mode:"preview", index:info?.currentIndex ?? stage()?.index ?? 0,
      count:info?.totalSlides ?? (document.querySelectorAll("section.slide").length || 1),
      dirty:false, busy:false};
  }
  function command(key){
    const p = window.ClickPresenter;
    if (key === "fullscreen") {
      if (document.fullscreenElement) document.exitFullscreen();
      else document.documentElement.requestFullscreen();
    } else if (key === "replay") p?.replay?.();
    else if (key === "prev" || key === "next") {
      const {index,count}=state();
      const to=index+(key==="prev"?-1:1);
      if (to>=0 && to<count) stage()?.goTo?.(to);
    }
  }
  window.m4Desktop={state, command, commitField(){}};
})()
