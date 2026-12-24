// Run with node tests/components.mjs. No template downloads or external browser profile.
import { withBrowser, sleep } from "../scripts/edge.mjs";
import { pathToFileURL, fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import path from "node:path";
import fs from "node:fs";
import kit from "../runtime/dad-components.js";
const root = fileURLToPath(new URL("../", import.meta.url));
// Exercise the shipping runtime without rewriting a previously published deck.
const deck = path.join(root, ".tmp/tests/tide-atlas");
fs.mkdirSync(deck,{recursive:true});
fs.cpSync(path.join(root,"decks/tide-atlas"),deck,{recursive:true,filter:s=>!["runtime","verify"].includes(path.basename(s))});
fs.cpSync(path.join(root,"runtime"),path.join(deck,"runtime"),{recursive:true});
const page=path.join(deck,"index.html");
const source=fs.readFileSync(page,"utf8");
if(!source.includes("runtime/dad-cues.js"))fs.writeFileSync(page,source.replace('<script src="runtime/motion-engine.js">','<script src="runtime/dad-cues.js"></script><script src="runtime/motion-engine.js">'));
const ids = Object.keys(kit.catalog);
assert.equal(ids.length, 7);
for (const bad of [
  [],
  { id: "no" },
  { id: "ink-trace", typo: 3 },
  { id: "sparkler", color: "red" },
  { id: "tide-ring", count: 1.5 },
  { id: "title-portal", speed: 0 },
  { id: "__proto__" },
])
  assert.throws(() => kit.markup(bad));
assert(kit.markup({ id: "title-portal", text: "a'&<b>" }).includes("a&#39;&amp;&lt;b&gt;"));
for (const f of [
  "dad-components.js",
  "dad-components.NOTICE.md",
  "dad-components.LICENSE.txt",
  "click-presenter.js",
])
  assert.deepEqual(
    fs.readFileSync(path.join(deck, "runtime", f)),
    fs.readFileSync(path.join(root, "runtime", f)),
    f,
  );
await withBrowser("runtime", async (c) => {
  const ev = (s) => c.eval(s);
  const key = async (key, code) => {
    for (const type of ["keyDown", "keyUp"]) await c.send("Input.dispatchKeyEvent", { type, key, code });
    await sleep(145);
  };
  const open = async (folder, ready) => {
    await c.send("Page.navigate", { url: pathToFileURL(path.join(folder, "index.html")).href });
    for (let i = 0; i < 140; i++) {
      if (await ev("document.readyState==='complete' && (" + ready + ")")) return;
      await sleep(50);
    }
    throw Error("Page didn't load " + folder);
  };
  await c.send("Network.enable");
  await c.send("Network.emulateNetworkConditions", {
    offline: true,
    latency: 0,
    downloadThroughput: 0,
    uploadThroughput: 0,
  });
  await open(path.join(root, "motion-components"), 'document.querySelectorAll("#choices button").length===9');
  const results = await ev("(" + checkEffects.toString() + ")()");
  for (const item of results)
    assert.ok(item.moved && item.repeat && item.changed && item.nonempty && item.opacity, JSON.stringify(item));
  for (const width of [375, 1280]) {
    await c.send("Emulation.setDeviceMetricsOverride", {
      width,
      height: 800,
      deviceScaleFactor: 1,
      mobile: width < 500,
    });
    assert(await ev("document.documentElement.scrollWidth<=innerWidth"));
  }
  const gallery = await ev("(" + checkGallery.toString() + ")()");
  assert.ok(gallery);
  await c.send("Emulation.setDeviceMetricsOverride", {
    width: 1920,
    height: 1080,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await open(deck, "!!window.ClickPresenter?.motion");
  await ev("window.sig=" + signature.toString() + ";ClickPresenter.autoplay.stop()");
  const first = "sig(document.querySelectorAll('canvas[data-dad-scene]')[1])";
  const opening = await ev(first);
  await sleep(537);
  assert.notEqual(opening, await ev(first));
  await ev("ClickPresenter.motion.seek(1,0,372);ClickPresenter.motion.close()");
  await sleep(60);
  const closed = await ev(first);
  await key("p", "KeyP");
  assert.notEqual(await ev(first), closed, "P did not replay the matte");
  const checks = await ev("(" + checkDeck.toString() + ")()");
  assert.deepEqual(checks, [true, true, true, true]);
  await key("e", "KeyE");
  assert(await ev("window.editor.isActive"));
  await key("Escape", "Escape");
  await c.send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-motion", value: "reduce" }],
  });
  await ev("ClickPresenter.prev()");
  await sleep(230);
  const mid = "sig(document.querySelectorAll('canvas[data-dad-scene]')[2])";
  assert.equal(await ev("document.querySelector('deck-stage').index"), 1);
  const reduced = await ev(mid);
  await key("p", "KeyP");
  await sleep(340);
  assert.equal(reduced, await ev(mid));
  // Closing a preview after replacing a slide can report an unmounted index.
  await ev("document.querySelector('deck-stage').dispatchEvent(new CustomEvent('dad:frameend',{detail:{slideIndex:-1,step:0}}))");
  await sleep(50);
  const errors = c.events
    .filter((e) => e.method === "Runtime.exceptionThrown")
    .map((e) => e.params.exceptionDetails.exception?.description);
  assert.deepEqual(errors, []);
  const network = c.events.filter(
    (e) => e.method === "Network.requestWillBeSent" && /^https?:/.test(e.params.request.url),
  );
  assert.equal(network.length, 0);
  console.log(
    JSON.stringify({
      ids,
      changedPixels: true,
      seekRepeatable: true,
      controls: true,
      offline: true,
      replay: true,
      editor: true,
      export: true,
      reduced: true,
    }),
  );
});
function signature(c) {
  const temp = document.createElement("canvas");
  temp.width = 384;
  temp.height = 216;
  const ctx = temp.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(c, 0, 0, 384, 216);
  let h = 1;
  for (const value of ctx.getImageData(0, 0, 384, 216).data) h = Math.imul(h ^ value, 16777619);
  return h;
}
function checkEffects() {
  const { create, catalog } = DadComponents;
  const c = document.createElement("canvas");
  c.width = 640;
  c.height = 360;
  const hash = () => c.toDataURL();
  const empty = hash();
  const layers = create(c, [{ id: "sparkler", step: 1, delay: 0.25, speed: 2 }]);
  layers.poster(0, "deck");
  if (hash() !== empty) throw Error("poster exposed the next step");
  layers.render(2, 0);
  if (hash() !== empty || layers.duration(0) !== 0) throw Error("step leaked");
  layers.render(0.1, 1);
  if (hash() !== empty || layers.duration(1) !== 1.85) throw Error("delay or duration");
  layers.render(0.9, 1);
  if (hash() === empty) throw Error("step not painted");
  return Object.keys(catalog).map((id) => {
    const s = create(c, id);
    s.render(0.71);
    const a = hash();
    s.render(1.47);
    const b = hash();
    s.render(0.71);
    const d = hash();
    s.poster();
    const original = hash();
    const variant = { id, scale: 0.72, x: 670, accent: "#34afe9", color: "#9556dd", speed: 1.65 };
    if (id === "title-portal") variant.text = "云帆起";
    create(c, variant).poster();
    const changed = hash() !== original;
    create(c, { id, opacity: 0 }).poster();
    return {
      id,
      nonempty: original !== empty,
      changed,
      moved: a !== b,
      repeat: a === d,
      opacity: hash() === empty,
    };
  });
}
function checkGallery() {
  const get = (id) => document.getElementById(id);
  get("play").click();
  get("time").value = 1.09;
  get("time").dispatchEvent(new Event("input"));
  const canvas = get("screen"),
    before = canvas.toDataURL();
  get("field-x").value = 263;
  get("field-x").dispatchEvent(new Event("input"));
  if (before === canvas.toDataURL()) return false;
  get("reset").click();
  get("bg").click();
  if (!get("plate").hidden) return false;
  for (const b of document.querySelectorAll("#choices button")) {
    b.click();
    if (!get("name").textContent || b.getAttribute("aria-pressed") !== "true") return false;
  }
  return true;
}
function checkDeck() {
  const m = ClickPresenter.motion;
  const out = [1, 2, 3].map((page) => {
    m.seek(page, 0, 0);
    const nodes = [
      ...document.querySelectorAll("section")[page - 1].querySelectorAll("canvas[data-dad-scene]"),
    ];
    const hash = (n) => {
      m.frame(n);
      return nodes.map((el) => sig(el)).join(",");
    };
    const a = hash(86),
      b = hash(177);
    return nodes.length > 0 && a !== b && hash(86) === a;
  });
  const copy = new DOMParser().parseFromString(m.cleanHTML(), "text/html");
  out.push(
    copy.querySelectorAll("canvas[data-dad-scene]").length === 4 &&
      !!copy.querySelector('script[src="runtime/dad-components.js"]') &&
      !copy.querySelector("[data-dad-preview],#dadStudio,[data-dad-leaving]"),
  );
  m.close();
  return out;
}
