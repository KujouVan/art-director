// Inspect only scenes that should stay alive while the speaker holds a page.
// Use the real playback clock. Opening the timeline would freeze ambient motion.
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { withBrowser, sleep } from "./edge.mjs";

const [source, target, seconds, output, region] = process.argv.slice(2);
if (!source || !/^\d+:\d+$/.test(target) || !output || !Number.isFinite(+seconds) || +seconds < 0)
  throw Error("用法 node scripts/check_hold.mjs 工程或单文件 页:步 主段结束秒数 验收目录 [x,y,宽,高]");
const [page, step] = target.split(":").map(Number);
const [x,y,width,height] = (region || "0,0,1920,1080").split(",").map(Number);
if (![x,y,width,height].every(Number.isInteger) || x<0 || y<0 || width<1 || height<1 || x+width>1920 || y+height>1080)
  throw Error("检查区域应在 1920×1080 舞台内");
const file = path.resolve(source, fs.statSync(source).isDirectory() ? "index.html" : "");
if (!fs.statSync(file).isFile()) throw Error("缺少 HTML");
fs.mkdirSync(output,{recursive:true});
await withBrowser(path.dirname(file), async c => {
  await c.send("Page.navigate", {url:pathToFileURL(file).href});
  for (let i=0;i<160;i++) {
    if (await c.eval("!!window.ClickPresenter && document.readyState==='complete'").catch(()=>false)) break;
    await sleep(80);
  }
  const stats=await c.eval("window.ClickPresenter?.getStats()");
  if (!stats?.slides[page-1] || step>stats.slides[page-1].steps) throw Error("演示未就绪或页码、步进不存在");
  await c.eval(`(async()=>{
    await document.fonts.ready;
    ClickPresenter.autoplay?.stop();
    const stage=document.querySelector("deck-stage");
    if(stage.index!==${page-1}) stage.goTo(${page-1});
    for(let i=0;i<${step};i++) ClickPresenter.next();
    return true;
  })()`);
  const start=performance.now(), snapshots=[];
  for (const offset of [3,5.3,9.1]) {
    const ms=(+seconds+offset)*1000;
    await sleep(Math.max(0,ms-(performance.now()-start)));
    if (!await c.eval(`ClickPresenter.getStats().currentIndex===${page-1} &&
       !document.hidden && !document.querySelector('deck-stage[data-dad-preview],deck-stage[data-presenter-editing]')`))
      throw Error("页面已切换、隐藏或进入编辑模式");
    const {data}=await c.send("Page.captureScreenshot",{format:"png",clip:{x,y,width,height,scale:.5}});
    const dest=path.join(output,`hold-p${page}-s${step}-${snapshots.length+1}.png`);
    fs.writeFileSync(dest,Buffer.from(data,"base64"));
    console.log(((performance.now()-start)/1000).toFixed(2)+"s", dest);
    snapshots.push(data);
  }
  if (c.events.some(e=>e.method==="Runtime.exceptionThrown")) throw Error("放映有脚本异常，请核查");
  if (new Set(snapshots).size===1) throw Error("三帧相同，请核对停留运动、区域和采样节奏");
  console.log("检测到画面变化。请看三帧确认目标在动，标题、读数和点击状态稳定。");
});
