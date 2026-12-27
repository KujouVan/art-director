// Only run on a local presentation explicitly selected for a preview.
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const [, , engine, deck, out] = process.argv;
const lib = (name) => import(pathToFileURL(path.join(engine, "scripts", name)).href);
const { withBrowser, sleep } = await lib("edge.mjs");
const { setupCapture } = await lib("frames.mjs");

await withBrowser(deck, async (cdp, origin) => {
  await cdp.send("Emulation.setDeviceMetricsOverride", {
    width: 768, height: 432, deviceScaleFactor: 1, mobile: false,
  });
  // Keep the off-screen sample silent. No audio data goes in the contact sheet.
  await cdp.send("Page.addScriptToEvaluateOnNewDocument", {
    source: `document.addEventListener('play', e => { e.target.muted = true }, true);
             if (window.AudioContext) AudioContext.prototype.resume = async () => {};`,
  });
  await cdp.send("Page.navigate", { url: origin + "/index.html?verify=all" });
  for (let i = 0; i < 120; i++) {
    if (await cdp.eval("document.readyState === 'complete' && !!window.ClickPresenter").catch(() => false)) break;
    await sleep(100);
  }
  await cdp.eval("document.fonts.ready.then(()=>true)");
  await setupCapture(cdp);
  const duration = await cdp.eval(`(async () => {
    const m = ClickPresenter.motion;
    if (!m?.seek) return 0;
    m.seek(1,0,0);
    document.querySelector("deck-stage").setEditorInsets({});
    await document.fonts.ready;
    return m.inspect().maxFrame;
  })()`);
  const shot = async (name, frame) => {
    if (duration) await cdp.eval("ClickPresenter.motion.frame(" + frame + ").frame");
    await cdp.eval("new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true))))");
    const {data} = await cdp.send("Page.captureScreenshot", {format:"jpeg", quality:90});
    fs.writeFileSync(path.join(out, name+".jpg"), Buffer.from(data,"base64"));
  };
  const long = duration > 240;
  const poster = long ? Math.round(duration * Number(process.argv[5] ?? 0.45)) : duration;
  const span = Math.min(120, duration);
  const start = Math.max(0, Math.min(duration - span, poster - Math.floor(span / 2)));
  if (!duration) await cdp.eval("ClickPresenter.revealAll(0);true");
  await shot("cover", poster);
  if (duration > 4) {
    for (let i = 0; i < 24; i++) await shot(i, start + Math.round(span*i/23));
  }
  await cdp.send("Browser.close").catch(() => {});
});
