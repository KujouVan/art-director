// Opt in per deck. A single clock drives the presenter's own next() and step handlers.
(() => {
  // Register before the presenter mounts and consumes navigation keys.
  if (!document.querySelector('deck-stage[data-playback="auto"]')) return;
  let handleKey;
  addEventListener("keydown", event => handleKey?.(event), true);
  function mount() {
    const stage = document.querySelector('deck-stage[data-playback="auto"]');
    const presenter = window.ClickPresenter;
    if (!stage || !presenter || presenter.autoplay || new URLSearchParams(location.search).get("verify") === "all") return;
    const slides = [...stage.querySelectorAll(":scope > section")];
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const holds = slides.map(s => {
      const seconds = Number(s.dataset.hold || stage.dataset.hold || 7);
      return Number.isFinite(seconds) && seconds >= 1 && seconds <= 120 ? seconds : 7;
    });
    const blocked = () => document.hidden || window.editor?.isActive || presenter.motion?.active ||
      stage.hasAttribute("data-dad-preview") ||
      !!document.querySelector('.dad-overview[data-open="true"],[popover]:popover-open,#dadInkToggle:checked');
    let running = !reduced.matches, ended = false, timer, hint;
    const button = document.createElement("button");
    button.className = "export-hidden";
    button.type = "button";
    button.setAttribute("data-html-deck-editor-ui", "");
    button.setAttribute("data-interactive", "");
    button.style.cssText = "position:fixed;top:10px;right:12px;z-index:2147482000;padding:7px 13px;color:white;" +
      "background:#102033cf;border:1px solid #ffffff38;border-radius:18px;font:13px system-ui;cursor:pointer";
    document.body.append(button);
    function show() {
      clearTimeout(hint);
      button.hidden = !!blocked();
      button.textContent = ended ? "重新放映 A" : running ? "暂停连播 A" : "继续连播 A";
      button.setAttribute("aria-pressed", String(running));
      hint = setTimeout(() => { if (!button.matches(":focus-visible")) button.hidden = true; }, 1900);
    }
    function schedule() {
      clearTimeout(timer);
      if (!running) return;
      if (blocked()) { button.hidden = true; timer = setTimeout(schedule, 350); return; }
      timer = setTimeout(() => {
        if (blocked()) { schedule(); return; }
        const last = slides[stage.index];
        if (stage.index === slides.length - 1 && !last.querySelector("[data-step]:not([data-step-shown])")) {
          running = false;
          ended = true;
          show();
          return;
        }
        presenter.next();
        schedule();
      }, holds[stage.index] * 1000);
    }
    function stop() {
      clearTimeout(timer);
      running = ended = false;
      show();
    }
    function toggle() {
      if (blocked()) return;
      if (running) return stop();
      if (ended) {
        if (stage.index === 0) presenter.replay();
        else stage.goTo(0);
      }
      ended = false;
      running = true;
      schedule();
      show();
    }
    presenter.autoplay = { get running() { return running; }, get ended() { return ended; }, toggle, stop };
    stage.addEventListener("slidechange", () => { ended = false; schedule(); });
    stage.addEventListener("dad:step", schedule);
    document.addEventListener("visibilitychange", schedule);
    reduced.addEventListener("change", () => { if (reduced.matches) stop(); });
    handleKey = e => {
      if (blocked() || e.isComposing || e.altKey || e.metaKey || e.ctrlKey ||
          e.target.closest?.("input,textarea,select,[contenteditable=true]")) return;
      const key = e.key.toLowerCase();
      if (key === "a" && !e.repeat) { e.preventDefault(); toggle(); }
      if (["arrowleft","arrowright","arrowup","arrowdown","pageup","pagedown"," ","enter","home","end"].includes(key)) stop();
      if (["g","p"].includes(key) || (window.editor && ["e","m"].includes(key))) { button.hidden = true; schedule(); }
    };
    button.onclick = () => { button.blur(); toggle(); };
    addEventListener("click", e => {
      if (blocked() || e.target.closest?.("[data-interactive],button,a,input,.dad-hud,.dad-overview")) return;
      stop();
    }, true);
    addEventListener("pointermove", show, {passive:true});
    schedule();
    show();
  }
  if (document.readyState === "loading") addEventListener("DOMContentLoaded", mount, { once:true });
  else mount();
})();
