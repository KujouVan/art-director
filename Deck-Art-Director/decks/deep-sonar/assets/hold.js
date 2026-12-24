// Let a finished shot keep moving without starting a new presentation step.
// The scene owns the pixels. Never advance the cue, DOM values or audio here.
function holdScene(slide, draw, fps = 24) {
  const stage = slide.closest("deck-stage");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const proof = new URLSearchParams(location.search).get("verify") === "all";
  let ready = false, raf = 0, elapsed = 0, last = 0;
  const allowed = () => ready && !proof && !reduced.matches && !document.hidden &&
    slide.isConnected && slide.hasAttribute("data-deck-active") &&
    !stage.hasAttribute("data-presenter-editing") && !stage.hasAttribute("data-dad-preview") &&
    !document.querySelector('.dad-overview[data-open="true"]');

  function tick(now) {
    raf = 0;
    if (!allowed()) return;
    const dt = now - last;
    if (dt >= 1000 / fps - 1) {
      elapsed += Math.min(0.12, dt / 1000);
      last = now;
      draw(elapsed);
    }
    raf = requestAnimationFrame(tick);
  }
  function resume() {
    if (!allowed()) {
      cancelAnimationFrame(raf);
      raf = 0;
    } else if (!raf) {
      last = performance.now();
      raf = requestAnimationFrame(tick);
    }
  }
  // A seek or replay hands ownership back to the deterministic renderer.
  slide.addEventListener("dad:progress", ({detail: d}) => {
    const done = d.time >= d.duration - 1e-7;
    if (!done || stage.hasAttribute("data-dad-preview")) elapsed = 0;
    if (done !== ready) {
      ready = done;
      resume();
    }
  });
  const observer = new MutationObserver(resume);
  observer.observe(slide, {attributes:true, attributeFilter:["data-deck-active"]});
  observer.observe(stage, {attributes:true, attributeFilter:["data-presenter-editing", "data-dad-preview"]});
  function observeOverview() {
    const overview = document.querySelector(".dad-overview");
    if (overview) observer.observe(overview, {attributes:true, attributeFilter:["data-open"]});
    resume();
  }
  if (document.readyState === "loading")
    window.addEventListener("load", observeOverview, {once:true});
  else observeOverview();
  document.addEventListener("visibilitychange", resume);
  reduced.addEventListener("change", resume);
  window.addEventListener("pageshow", resume);
}
