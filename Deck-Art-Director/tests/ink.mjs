// Run with node tests/ink.mjs. Use the real presenter and browser pointer
// capture, including the synthesized click after dragging back to the start.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {withBrowser, sleep} from "../scripts/edge.mjs";

const base = fileURLToPath(new URL("../", import.meta.url));
const fixture = path.join(base, ".tmp/ink");
fs.mkdirSync(fixture, {recursive:true});
fs.writeFileSync(path.join(fixture, "index.html"), `<!doctype html>
<meta charset="utf-8"><base href="/">
<link rel="stylesheet" href="runtime/click-presenter.css">
<deck-stage width="1920" height="1080" data-playback="auto" data-hold="2">
  <section data-label="A"><button id="demo" onclick="this.textContent='ok'">test</button><p data-step="1">Step</p></section>
  <section data-label="B">Next</section>
</deck-stage>
<script src="runtime/deck-stage.js"></script>
<script src="runtime/click-presenter.js"></script>
<script src="runtime/auto-play.js"></script>`);

await withBrowser(base, async (c, origin) => {
  const ev = s => c.eval(s);
  const until = async (condition, what) => {
    for (let t=0; t<100; ++t) { if (await ev(condition)) return; await sleep(40); }
    throw Error("timeout: " + what);
  };
  const mouse = (type,x,y,button="left") => c.send("Input.dispatchMouseEvent", {
    x,y,type,button,buttons:type === "mouseReleased" || button==="none" ? 0 : button==="left" ? 1 : 2,
    clickCount:type==="mouseMoved" ? 0 : 1
  });
  const stroke = async (points, button="left") => {
    await mouse("mousePressed",...points[0],button);
    for(const p of points.slice(1)) await mouse("mouseMoved",...p,button);
    await mouse("mouseReleased",...points.at(-1),button);
  };
  const tap = async selector => {
    await mouse("mouseMoved",860,445,"none");
    const pos=await ev(`(()=>{const b=document.querySelector('${selector}').getBoundingClientRect();return [b.x+b.width/2,b.y+b.height/2]})()`);
    assert(pos[0] && pos[1],selector+" is visible");
    await stroke([pos]);
  };
  const toggle = () => tap("#dadInkToggle");
  const load = async () => {
    await c.send("Page.navigate",{url:origin+"/.tmp/ink/index.html"});
    await until("!!window.ClickPresenter?.autoplay", "player");
    await ev(`window.pen=document.querySelector("#dadInkToggle");
      window.pad=()=>document.querySelector(".dad-ink-layer canvas");
      window.pixel=(x,y)=>pad().getContext("2d").getImageData(x*devicePixelRatio,y*devicePixelRatio,1,1).data[3];
      window.atStart=()=>!document.querySelector("[data-step-shown]")&&document.querySelector("deck-stage").index===0;
      window.menus=[]; addEventListener("contextmenu",e=>menus.push(e.defaultPrevented));true`);
    assert(await ev("!pen.checked && !pad() && ClickPresenter.autoplay.running"));
  };
  await c.send("Emulation.setDeviceMetricsOverride",{width:960,height:540,deviceScaleFactor:2,mobile:false});
  await load();
  await toggle();
  assert(await ev("pen.checked && pad().width===1920 && !ClickPresenter.autoplay.running"));
  await tap("#demo");
  assert(await ev("document.querySelector('#demo').textContent==='ok'"));
  await stroke([[200,125],[395,125],[395,230],[200,230],[200,125]]);
  await until("pixel(280,125)>0","closed stroke");
  assert(await ev("atStart()"));
  await sleep(650);
  await mouse("mousePressed",765,430,"right");
  await mouse("mouseMoved",500,310,"right");
  await until("pixel(620,310)>0 && pixel(620,365)===0","box while dragging");
  await mouse("mouseReleased",500,310,"right");
  await sleep(820);
  assert(await ev("pixel(280,125)>0 && pixel(620,310)>0 && menus.at(-1)===true"));
  await until("Number(pad().style.opacity)<1 && Number(pad().style.opacity)>0","fading");
  await until("pixel(280,125)===0 && pixel(620,310)===0","automatic clearing");
  assert(await ev("atStart()"));
  console.log("PASS closed loop, live reverse box, DPI, group timeout, autoplay pause");

  await stroke([[690,92],[451,282]],"right");
  await until("pixel(550,92)>0","new rectangle");
  await stroke([[450,220]],"right");
  assert(await ev("pixel(550,92)===0 && atStart()"));
  await stroke([[500,236],[504,236]]);
  assert(await ev("!!document.querySelector('[data-step-shown]')"));
  await stroke([[65,126]]);
  assert(await ev("atStart()"));
  await stroke([[210,240],[380,240]]);
  await until("pixel(300,240)>0","handwriting");
  await ev("ClickPresenter.next();true");
  assert(await ev("pixel(300,240)===0 && pen.checked"));
  await toggle();
  await stroke([[580,280]],"right");
  assert(await ev("menus.at(-1)===false && !pad()"));
  console.log("PASS manual clear, click slop, backward click, step cleanup, context menu");

  await tap("#dadInkOptions");
  await tap('.dad-ink-colors button:nth-child(3)');
  await tap("#dadInkGlow");
  for (const sel of ["#dadInkSize","#dadInkHold"]) await tap(sel);
  const values = 'Array.from(document.querySelectorAll("#dadInkPanel input"),i=>i.type==="checkbox"?i.checked:i.value).concat(document.querySelector("[data-ink-color][aria-pressed=true]").dataset.inkColor)';
  const chosen = await ev(values);
  assert.deepEqual(chosen.slice(2),[false,"#48edb3"]);
  assert.notEqual(chosen[0],"5");
  assert.notEqual(chosen[1],"1.2");
  await toggle();
  await load();
  await toggle();
  assert.deepEqual(await ev(values),chosen);
  await toggle();
  await ev("ClickPresenter.autoplay.toggle();true");
  assert(await ev("ClickPresenter.autoplay.running"));
  assert.deepEqual(c.events.filter(e=>e.method==="Runtime.exceptionThrown"),[]);
  console.log("PASS color, width, hold and glow saved; pen opens off; autoplay resumes on request");
});
