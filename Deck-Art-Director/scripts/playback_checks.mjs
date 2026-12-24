// Advance the browser clock, never the slide index. Exercise the real offline
// timer, click presenter and step events without waiting minutes for a long deck.
export async function auditPlayback(cdp, url, ready, requested) {
  // E saves the page visited during interaction checks. In the verifier's disposable
  // browser and loopback origin only, start from a fresh file-open state.
  await cdp.send("Page.navigate", { url: "about:blank" });
  await cdp.send("Storage.clearDataForOrigin", { origin: new URL(url).origin, storageTypes: "local_storage" });
  await cdp.send("Page.navigate", { url: url + "#1" });
  await ready();
  const state = await cdp.eval(`(() => {
    const d = document.querySelector("deck-stage");
    const pages = [...d.querySelectorAll(":scope > section")];
    const plan = ClickPresenter.getStats().slides;
    const times = pages.map((s,i) => {
      const hold = Number(s.dataset.hold || d.dataset.hold || 7);
      return (hold >= 1 && hold <= 120 ? hold : 7) * 1000 * (1 + plan[i].steps);
    });
    window.__auditPages = [d.index + 1];
    d.addEventListener("slidechange", () => window.__auditPages.push(d.index + 1));
    return { mode: d.dataset.playback || "manual", running: !!ClickPresenter.autoplay?.running, times };
  })()`);
  const result = { requested, mode: state.mode, running: state.running, ok: false };
  if (requested === "manual") return { ...result, ok: state.mode === "manual" && !state.running };
  if (state.mode !== "auto" || !state.running) return result;
  const budget = state.times.reduce((a, b) => a + b, 0) + 600;
  const start = cdp.events.length;
  try {
    await cdp.send("Emulation.setVirtualTimePolicy", { policy: "advance", budget });
    const deadline = Date.now() + 30000;
    while (!cdp.events.slice(start).some(e => e.method === "Emulation.virtualTimeBudgetExpired")) {
      if (Date.now() > deadline) return { ...result, reason: "浏览器连播检查超时" };
      await new Promise(resolve => setTimeout(resolve, 35));
    }
    const { pages, ended } = await cdp.eval("({pages:window.__auditPages,ended:!!ClickPresenter.autoplay?.ended})");
    return { ...result, pages, ended, ok: ended && pages.length === state.times.length &&
      pages.every((n, i) => n === i + 1) };
  } finally {
    await cdp.send("Emulation.setVirtualTimePolicy", { policy: "pause" });
  }
}
