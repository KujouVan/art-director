// Runs inside the same isolated Edge session as verify_deck. No recording of the user's browser.
import fs from "node:fs";
import path from "node:path";

export async function auditMotion(cdp) {
  return cdp.eval("(" + check.toString() + ")()");
}
function check() {
  const motion = window.ClickPresenter?.motion;
  if (!motion) return null;
  const stats = ClickPresenter.getStats();
  const checks = [];
  const issues = new Set();
  const engine = window.DeckMotion, cues = window.DadCues;
  function checkSource(copy) {
    copy.querySelectorAll("deck-stage > section").forEach((slide,i)=>{
      const all=[slide,...slide.querySelectorAll("[data-fx],[data-step],[data-dad-shake],[data-dad-progress],[data-dad-bind],[data-dad-scene],[data-dad-sync]")];
      all.forEach((el,n)=>{
        const d=el.dataset;
        const report=msg=>issues.add("第 "+(i+1)+" 页 "+(el.id?"#"+el.id:el.localName+"（对象 "+(n+1)+"）")+" · "+msg);
        if(d.fxEase&&engine?.eases&&!Object.hasOwn(engine.eases,d.fxEase))report("未知缓动 "+d.fxEase);
        if(engine?.attrs&&engine?.limits)for(const [key,[lo,hi]] of Object.entries(engine.limits)){
          const v=el.getAttribute(engine.attrs[key]);
          if(v!==null&&(!v.trim()||!(Number(v)>=lo&&Number(v)<=hi)))report(engine.attrs[key]+" 超出范围 "+lo+"–"+hi);
        }
        if(d.fx && engine?.effects && d.fx!=="scale"&&!Object.hasOwn(engine.effects,d.fx))report("未知 data-fx="+d.fx);
        if(engine?.conflictsWithNumber?.(el,d.fx||d.stepAnim)) report("数字联动与 "+(d.fx||d.stepAnim)+" 同时改字，改用父层淡入或移除文字效果");
        for(const key of ["dadShake","dadProgress","dadBind"]){
          if(!(key in d))continue;
          if(!cues){report("缺少 dad-cues.js");continue}
          if(!cues.decode)continue; // Older bundled runtimes keep their original contract.
          try{
            const o=cues.decode(key,d[key]);
            if((key==="dadBind"||o.at!=null)&&!el.closest("[data-dad-progress]"))report(key+" 需要进度容器");
            if(key==="dadBind"&&o.type==="number"&&el.children.length)report("数字联动需要纯文字节点");
            if(key==="dadBind"&&o.type==="path"&&typeof el.getTotalLength!=="function")report("路径绘制需要 SVG 几何对象");
            if(key==="dadBind"&&o.type!=="pulse"&&(o.start??0)===(o.end??100))report("进度起点和终点不能相同");
            if(key==="dadBind"&&["x","y","scale","pulse"].includes(o.type)&&"dadShake" in d)report("震动与位姿联动需要分层");
            if(key==="dadProgress"&&o.mode==="steps"&&o.step===0)report("点击推进应从第 1 步或以后开始");
            const driver=el.closest("[data-dad-progress]");
            if(driver&&window.DadLinks&&((key==="dadShake"&&o.at!=null)||(key==="dadBind"&&o.type==="pulse"))){
              const config=cues.decode("dadProgress",driver.dataset.dadProgress);
              if(!window.DadLinks.timing(config,key==="dadShake"?o:{at:o.at??100}))report("进度未越过触发阈值");
            }
            if(key==="dadShake"&&!el.children.length&&!el.textContent.trim()&&el.matches("div[data-dad-cover]")&&!el.className&&!el.style.background&&!el.id)
              report("震动层为空，请将 data-dad-shake 写到实际受力对象上");
          }catch(e){report(key+" "+e.message)}
        }
        if("dadScene" in d)try{
          if(!window.DadComponents||el.localName!=="canvas")throw Error("需要 canvas 和 dad-components.js");
          window.DadComponents.markup(JSON.parse(d.dadScene));
          if("dadSync" in d&&!el.closest("[data-dad-progress]"))report("同步画布缺少进度容器");
        }catch(e){report("data-dad-scene "+e.message)}
      });
    });
  }
  // Pixel repeatability cannot tell whether a number agrees with its controller.
  function checkValues(slide){
    if(!cues?.decode)return;
    for(const el of slide.querySelectorAll("[data-dad-bind]")){
      let o;
      try{o=cues.decode("dadBind",el.dataset.dadBind)}catch{continue}
      const driver=el.closest("[data-dad-progress]");
      const value=driver?.style.getPropertyValue("--dad-progress");
      if(!value||!["number","bar"].includes(o.type))continue;
      const from=o.start??0,to=o.end??100;
      const k=Math.max(0,Math.min(1,(Number(value)*100-from)/(to-from||1)));
      const issue=msg=>issues.add("第 "+([...slide.parentElement.children].indexOf(slide)+1)+" 页 "+(el.id||el.localName)+" · "+msg);
      if(o.type==="number"){
        const expected=(o.prefix||"")+((o.from??0)+((o.to??100)-(o.from??0))*k).toFixed(o.decimals||0)+(o.suffix||"");
        if(expected!==el.textContent)issue("读数与进度不一致，预期 "+expected+"，实际 "+el.textContent.slice(0,32));
      }else if(o.axis!=="radial"){
        const percent=el.style.clipPath.match(/([\d.]+(?:e[-+]?\d+)?)%/i);
        if(!percent ? (k<.99999||!el.style.clipPath) : Math.abs(Number(percent[1])-100*(1-k))>.002)
          issue("进度条与进度不一致");
      }
    }
  }
  // Keep transport health separate from evidence of motion. A static reading page
  // can seek and rewind cleanly. It still cannot count as a moving key scene.
  const probe = document.createElement("canvas");
  probe.width = 256;
  probe.height = 144;
  const ctx = probe.getContext("2d", { willReadFrequently: true });
  function canvasMark(slide) {
    return Array.from(slide.querySelectorAll("canvas"), el => {
      if (!el.width || !el.height || !el.getClientRects().length) return null;
      try {
        ctx.clearRect(0, 0, probe.width, probe.height);
        ctx.drawImage(el, 0, 0, probe.width, probe.height);
        const bytes = ctx.getImageData(0, 0, probe.width, probe.height).data;
        let hash = 2166136261;
        for (const channel of bytes) hash = Math.imul(hash ^ channel, 16777619);
        return hash >>> 0;
      } catch {
        probe.width = 256;
        return null;
      }
    });
  }
  const mark = () => {
    const slide = document.querySelector("deck-stage > [data-deck-active]");
    checkValues(slide);
    const all = slide.querySelectorAll(
      "[data-dad-progress],[data-dad-bind],[data-dad-shake],[data-fx], [data-step], [data-fx] *, [data-dad-draw-progress], svg [stroke-dasharray]",
    );
    const dom = Array.from(all, (el) => [
      el.getAttribute("style"),
      el.textContent,
      el.getAttribute("data-step-shown"),
    ]);
    return { dom: JSON.stringify(dom), canvas: JSON.stringify(canvasMark(slide)) };
  };
  try {
    motion.open();
    for (const s of stats.slides) {
      for (let step = 0; step <= s.steps; step++) {
        motion.seek(s.index + 1, step, 0);
        const info = motion.inspect();
        const first = mark();
        const middle = Math.floor(info.maxFrame * 0.4);
        const samples = [0.2, 0.4, 0.75, 1].map(t => {
          motion.frame(Math.floor(info.maxFrame * t));
          return mark();
        });
        motion.frame(middle);
        const again = mark();
        const domChanged = samples.some(m => m.dom !== first.dom);
        const canvasChanged = samples.some(m => m.canvas !== first.canvas);
        checks.push({
          page: s.index + 1,
          step,
          maxFrame: info.maxFrame,
          repeatable: again.dom === samples[1].dom && again.canvas === samples[1].canvas,
          domChanged,
          canvasChanged,
          changed: domChanged || canvasChanged,
          positioned: info.page === s.index + 1 && info.step === step && motion.inspect().frame === middle,
        });
      }
    }
    const html = motion.cleanHTML();
    const copy = new DOMParser().parseFromString(html, "text/html");
    checkSource(copy);
    const clean =
      !copy.querySelector(
        "#dadStudio,[data-dad-transient],[data-dad-leaving],[data-dad-preview],[data-step-shown],[data-presenter-editing]",
      ) && copy.querySelectorAll("deck-stage > section").length === stats.totalSlides;
    return {
      declarationIssues: [...issues],
      ok: issues.size === 0 && clean && checks.length > 0 && checks.every((c) => c.repeatable && c.positioned),
      clean,
      checks,
    };
  } finally {
    motion.close();
  }
}

export async function captureCue(cdp, file, id, outDir) {
  const request = JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
  if (request.format !== "dad.motion.notes/1" || !Array.isArray(request.notes))
    throw new Error("需要动效面板导出的 motion-notes.json");
  const note = id ? request.notes.find((n) => n.id === id) : request.notes.at(-1);
  if (!note?.target) throw new Error("在批注文件中找不到目标");
  const deck = await cdp.eval("document.title");
  if (deck !== request.deck) throw new Error("批注与演示标题不一致，已停止定位");
  const state = await cdp.eval("(" + locate.toString() + ")(" + JSON.stringify(note) + ")");
  const screenshot = "motion-cue.png";
  const shot = await cdp.send("Page.captureScreenshot", { format: "png" });
  fs.writeFileSync(path.join(outDir, screenshot), Buffer.from(shot.data, "base64"));
  const matches =
    state.label === note.target.label &&
    state.selector === note.target.selector &&
    state.frame === note.target.frame &&
    JSON.stringify(state.settings) === JSON.stringify(note.target.settings);
  return { id: note.id, screenshot, matches, state, region: note.region };
}

async function locate(note) {
  const motion = window.ClickPresenter?.motion;
  if (!motion) throw new Error("此演示未加载动效面板");
  motion.locate(note);
  const stage = document.querySelector("deck-stage");
  const studio = document.querySelector("#dadStudio");
  // Hide host controls in this temporary capture session while keeping the flash layer.
  for (const el of document.querySelectorAll("[data-html-deck-editor-ui]")) {
    if (el !== studio) el.style.setProperty("display", "none", "important");
  }
  for (const el of studio.querySelectorAll(".dm-top, .dm-side, .dm-bar, #dmFocus, #dmBox")) {
    el.hidden = true;
  }
  Object.assign(studio.querySelector("#dmPick").style, {
    left: "0",
    top: "0",
    width: "100vw",
    height: "100vh",
  });
  stage.setEditorInsets({});
  await document.fonts.ready;
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  return motion.inspect();
}
