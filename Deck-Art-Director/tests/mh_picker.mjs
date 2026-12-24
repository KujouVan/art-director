// UI integration against a running shared studio. No project or study is saved.
import assert from "node:assert/strict";
import {withBrowser,sleep} from "../scripts/edge.mjs";
import fs from "node:fs";
const base=process.env.STUDIO_URL||'http://127.0.0.1:8765';
fs.mkdirSync('.tmp/atlas',{recursive:true});
await withBrowser("runtime",async c=>{
 const ev=s=>c.eval(s);
 const shot=async name=>fs.writeFileSync('.tmp/atlas/'+name+'.png',Buffer.from((await c.send("Page.captureScreenshot",{format:"png"})).data,"base64"));
 const size=(width,height)=>c.send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
 const wait=async (q,d=5000)=>{
  for(let i=0;i<d/100;i++){if(await ev(q))return;await sleep(100)}
  throw Error("timeout "+q+" "+(await ev("document.body.innerText.slice(0,400)")))
 };
 const click=sel=>ev('document.querySelector('+JSON.stringify(sel)+').click()');
 const set=(field,val)=>ev('(()=>{let m=document.querySelector("[name='+field+']");m.value="'+val+'";m.dispatchEvent(new Event("change",{bubbles:true}))})()');
 const remote=()=>c.events.filter(e=>e.method==='Network.requestWillBeSent'&& /\/api\/studio\/mh|motionharness/i.test(e.params.request.url));
 await c.send('Network.enable');
 await size(1440,960);
 try{
  await c.send('Page.navigate',{url:base+'/#motion'});
  const gallery='document.getElementById("atlas-frame")?.contentDocument',frame='document.getElementById("text-frame")?.contentDocument';
  await wait(gallery+'?.querySelectorAll("#choices button").length===9',10000);
  await sleep(700);await shot('workbench');
  await click('[data-view=text]');
  await wait(frame+'?.querySelectorAll("[data-id]").length===10');
  assert.equal(await ev(gallery+'.getElementById("play").title'),"播放");
  const run=body=>ev('((d)=>{const get=id=>d.getElementById(id);'+body+'})('+frame+')');
  for(const id of await run('return [...d.querySelectorAll("[data-id]")].map(b=>b.dataset.id)')){
    await run('d.querySelector("[data-id='+id+']").click();get("restart").click()');
    await wait(frame+'.getElementById("clock").value>1');
    await wait(frame+'.getElementById("card").naturalWidth===1680');
    const state=await run(`
     const bar=get('clock'), max=Number(bar.max);
     const seek=n=>{bar.value=n;bar.dispatchEvent(new Event("input"));return get("live").innerHTML};
     const early=seek(0),mid=seek(Math.round(max*.4));seek(max);
     const text=[...get("live").children].map(el=>el.textContent);
     return {changed:early!==mid,repeat:mid===seek(Math.round(max*.4)),text,
       src:get('card').src.split('/').pop(), paused:get('play').title,
       fx:get('fx').textContent, max}
    `);
    console.log(id,state.max,state.changed,state.repeat);
    assert.equal(state.fx,id);assert.equal(state.src,id+'.png');
    assert.equal(state.paused,"播放");assert(state.changed&&state.repeat,id);
    assert.deepEqual(state.text,['潮起之前','TIDE RISING','2026.08']);
    // Validate painted pixels, including recovery after scrubbing from the end.
    const rect=await ev('((f)=>{let p=f.getBoundingClientRect(),b=f.contentDocument.getElementById("screen").getBoundingClientRect();return {x:Math.round(p.x+b.x),y:Math.round(p.y+b.y),width:Math.floor(b.width),height:Math.floor(b.height),scale:1}})(document.getElementById("text-frame"))');
    const grab=async()=> (await c.send('Page.captureScreenshot',{format:'png',clip:rect})).data;
    const before=await grab();
    const seek=n=>run('const bar=get("clock");bar.value='+n+';bar.dispatchEvent(new Event("input"))');
    await seek(state.max);assert(before!==await grab(),id+' pixels');
    await seek(Math.round(state.max*.4));assert(before===await grab(),id+' rewind');
    if(id==='type-focus'){await sleep(140);await shot('type')}
  }
  await click('#studio-launch');await wait('document.querySelector("#studio-create").open');
  await click('input[value=html]');await sleep(220);await shot('intake');
  assert(await ev('!document.getElementById("motion-options").hidden&&!/MotionHarness|在线模板/i.test(document.getElementById("studio-form").innerText)'));
  await set('motionMode','pick');await wait('document.querySelector("#local-motion-picks input")!=null');
  await set('intensity','static');assert(await ev('document.getElementById("motion-options").hidden'));
  await set('intensity','standard');await set("inputKind","text");await set("method","quick");
  assert(await ev('document.getElementById("motion-options").hidden'));
  await click('input[value=pptx]');assert(await ev('document.getElementById("motion-options").hidden'));
  await ev('document.getElementById("studio-create").close()');
  await c.send('Page.navigate',{url:base+'/?test=deep#motion-text'});
  await wait(frame+'?.getElementById("card")?.naturalWidth===1680');
  await size(390,844);await sleep(500);await shot("phone");
  for (const root of ["document",frame]){
    const [w,v,h,a]=await ev('((e)=>[e.scrollWidth,e.clientWidth,e.scrollHeight,e.clientHeight])('+root+'.documentElement)');
    console.log("phone",w,v,h,a);assert(w<=v+1);
    if(root===frame)assert(h<=a+1);
  }
  await size(1366,840);await click('[data-view=studies]');await sleep(300);
  assert.equal(remote().length,0);
  await click('[data-view=online]');await wait('document.getElementById("atlas-status").innerText&&!document.getElementById("atlas-status").innerText.includes("正在")',30000);
  await sleep(950);await shot('study');
  console.log('explicit online',remote().length,await ev('document.getElementById("atlas-status").innerText'));
  assert(remote().length>0);
  assert.equal(c.events.filter(e=>e.method==="Runtime.exceptionThrown").length,0);
 }catch(e){
  await shot("error");console.error(c.events.filter(e=>e.method==="Runtime.exceptionThrown"||e.method==="Network.responseReceived"&&e.params.response.status>=400).slice(0,5).map(e=>e.params.exceptionDetails?.exception?.description||e.params.response?.url));
  throw e;
 }
});
