// Exercise the exported HTML as a local file with Chromium networking disabled.
import {withBrowser,sleep} from "../scripts/edge.mjs";
import {pathToFileURL} from "node:url";
import assert from "node:assert/strict";
import path from "node:path";
const dir=process.argv[2]||"decks/island-radio";
await withBrowser("runtime",async c=>{
  await c.send("Network.enable");
  await c.send("Network.emulateNetworkConditions",{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
  await c.send("Page.navigate",{url:pathToFileURL(path.resolve(dir,"index.html")).href});
  for(let i=0;i<120;i++){
    if(await c.eval("!!window.ClickPresenter?.motion && document.readyState==='complete'")) break;
    await sleep(50);
  }
  const ev=expression=>c.eval(expression);
  const key=async(key,code)=>{
    for(const type of ['keyDown','keyUp'])await c.send('Input.dispatchKeyEvent',{type,key,code});
    await sleep(110);
  };
  assert.ok(await ev("!!window.ClickPresenter?.motion"));
  await ev(`window.hashInk=(idx=0)=>{
    const canvas=document.querySelectorAll('canvas[data-trace]')[idx];
    let data=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
    let mark=17;
    for(let i=3;i<data.length;i+=16)mark=Math.imul(mark^data[i],16777619);
    return mark
  };`);
  const first=await ev('hashInk()');
  await sleep(870);
  assert.notEqual(first,await ev('hashInk()'));
  await key('p','KeyP');
  const replay=await ev('hashInk()');
  await sleep(1190);
  assert.notEqual(replay,await ev('hashInk()'));
  await key("m","KeyM");
  const result=await ev(`(()=>{
    const m=ClickPresenter.motion;
    const checks=[];
    for(const page of [1,2]){
      m.seek(page,0,0);
      const at=frame=>{m.frame(frame);return hashInk(page-1)};
      const a=at(68),b=at(145),d=at(68);
      checks.push({max:m.inspect().maxFrame,changed:a!==b,repeated:a===d});
    }
    const html=m.cleanHTML();
    const copy=new DOMParser().parseFromString(html,"text/html");
    const clean=!!copy.querySelector('script[src="assets/trace.js"]')&&!copy.querySelector('[data-dad-preview],#dadStudio,[data-dad-leaving]')&&copy.querySelectorAll("canvas[data-trace]").length===2;
    m.close();
    return {checks,clean};
  })()`);
  assert.ok(result.clean&&result.checks.every(x=>x.max===264&&x.changed&&x.repeated));
  await key("e","KeyE");assert.ok(await ev("window.editor.isActive"));await key("Escape","Escape");
  await c.send("Emulation.setEmulatedMedia",{features:[{name:"prefers-reduced-motion",value:"reduce"}]});
  await sleep(150);
  const end=await ev("hashInk(1)");
  await key("p","KeyP");await sleep(600);
  assert.equal(await ev("hashInk(1)"),end);
  const calls=c.events.filter(x=>x.method==="Network.requestWillBeSent"&&/^https?:/.test(x.params.request.url));
  assert.equal(calls.length,0);
  const errors=c.events.filter(x=>x.method==="Runtime.exceptionThrown");
  assert.equal(errors.length,0);
  console.log(JSON.stringify({...result,networkRequests:0,reduced:true,editor:true,replay:true}));
});