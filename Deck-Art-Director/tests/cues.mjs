import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {pathToFileURL} from "node:url";
import {withBrowser,sleep} from "../scripts/edge.mjs";
import C from "../runtime/dad-cues.js";
for(const type of Object.keys(C.presets)) {
 const p=C.shake({type,seed:13,delay:.25,flash:.7});
 const idle={x:0,y:0,r:0,z:1,light:0};
 assert.deepEqual(C.pose(p,0),idle);
 const t=.25+p.duration*.59, sample=C.pose(p,t);
 assert.notDeepEqual(sample,idle);
 assert.deepEqual(C.pose(p,.25+p.duration),idle);
 assert.deepEqual(C.pose(p,t),sample);
 assert.equal(C.pose({...p,direction:"horizontal"},t).y,0);
 assert.equal(C.pose({...p,direction:"vertical"},t).x,0);
}
// A camera move has a wind-up, held pose, launch and smaller rebounds.
// Sample time directly so scrub order and the monitor refresh rate cannot affect it.
{
 const p=C.shake({type:"cinematic",delay:1,duration:1.7,zoom:1.29,strength:32,rotation:1.08,seed:91,hz:6.6,flash:.27});
 const frame=n=>C.pose(p,n/60);
 const apex=frame(111),kick=frame(114),reverse=frame(120);
 assert(frame(75).z<1.04&&frame(95).z>1.2);
 assert.equal(frame(105).z,apex.z);
 assert.equal(frame(110).x,apex.x);
 assert.equal(frame(110).light,0);
 assert(apex.light>.26&&frame(113).light<apex.light);
 assert(apex.z-frame(117).z>.225);
 assert(apex.x*kick.x<0&&kick.x*reverse.x<0);
 assert(Math.abs(reverse.x)<Math.abs(kick.x)*.55);
 assert(frame(125).z>reverse.z&&frame(150).z<1.02);
 assert.deepEqual(frame(111),apex);
 for(const type of ["cinematic","shock"]){
   const q=C.shake({type,delay:1,flash:.2});
   const at=1+q.duration*(type==="cinematic"?.5:.22);
   const left=C.pose(q,at-1e-7),right=C.pose(q,at+1e-7);
   for (const key of ["x","y","r","z"])assert(Math.abs(left[key]-right[key])<.001);
 }
}
for(const mode of ["continuous","steps"]) {
 const config={values:[38,52,68,84,100],duration:3.6,delay:.13,ramp:.57,mode};
 const group=C.progress(config,mode==="steps"?3:0);
 assert(Math.abs(group.value(group.crossing(79))-79)<.0001);
 assert.equal(group.value(0),mode==="steps"?68:38);
 assert.equal(group.value(10),mode==="steps"?84:100);
 assert.equal(C.progress({...config,mode:"steps"},4).crossing(84),Infinity);
}
const local=pathToFileURL(path.resolve("decks/deep-sonar/index.html")).href;
const wait=async(c,s)=>{for(let n=0;n<150;n++){if(await c.eval(s))return;await sleep(90)}throw Error("timeout "+s)};
await withBrowser(".",async c=>{
 const ev=s=>c.eval(s);
 await c.send("Page.navigate",{url:local});
 await wait(c,"!!window.ClickPresenter?.motion");
 const results=await ev(`(()=>{
 const P=ClickPresenter,M=P.motion,stage=document.querySelector('deck-stage');
 const deck=stage.children;
 const frame=(i)=>{M.frame(i);const z=deck[2];return [z.querySelector('.field').style.cssText,z.querySelector('.hud').style.cssText,z.querySelector('[data-dad-transient]')?.style.opacity]};
 M.seek(3,0,0);
 const a=frame(99),b=frame(125),r=frame(99);
 const copy=new DOMParser().parseFromString(M.cleanHTML(),'text/html');
 const dirty=!!copy.querySelector('[data-dad-transient],[data-dad-preview],[style*="--dad-progress"],[data-dad-shake][style*="translate"]');
 M.close();
 P.prev();P.next();P.prev();P.next();M.open();M.close();
 return {a,b,r,dirty,after:!!stage.querySelector('[data-dad-transient]')};
 })()`);
 console.log(results);
 assert.deepEqual(results.a,results.r);
 assert.notEqual(results.a[0],results.b[0]);
 assert.equal(results.a[1],results.b[1]);
 assert(!results.dirty&&!results.after);
 await ev("ClickPresenter.replay();true");await sleep(280);await ev("editor.toggleEditMode();true");await sleep(160);
 assert(await ev("editor.isActive&&!document.querySelector('[data-dad-transient]')"));
 await ev("editor.toggleEditMode();true");await sleep(150);
 await c.send("Emulation.setEmulatedMedia",{features:[{name:'prefers-reduced-motion',value:'reduce'}]});await sleep(350);
 assert(await ev("!document.querySelector('[data-dad-transient]') && !document.querySelector('.shot3 .field').style.scale"));
 await c.send("Emulation.setEmulatedMedia",{features:[]});
 const test=await ev(`(()=>{
 const div=document.createElement('div');div.innerHTML='<div data-dad-progress><strong data-dad-bind="number">100</strong><div data-dad-bind="bar"></div><aside data-dad-bind="mask"></aside><svg><path d="M0 0h80" data-dad-bind="path"/></svg><div class="prop" data-dad-bind="opacity"></div><div class="shake"></div></div>';
 div.firstChild.dataset.dadProgress=JSON.stringify({values:[0,100],duration:2,linear:true});
 div.querySelector('.shake').dataset.dadShake=JSON.stringify({at:50,type:'shock',flash:.5});
 const m=DadCues.create(div,0);const at=t=>{m.seek(t);return div.innerHTML};
 const a=at(1.12),b=at(1.8),r=at(1.12);m.seek(1);
 const val=[div.querySelector("strong").textContent,div.querySelector("aside").style.clipPath,div.querySelector("path").style.strokeDashoffset,div.querySelector(".prop").style.opacity];
 m.dispose();return [a===r,a!==b,...val,div.querySelector("strong").textContent]
 })()`);
 console.log(test);
 assert(test[0]&&test[1]&&test[2]==="50"&&test[3].includes("50%")&&parseFloat(test[4])===40&&test[5]==="0.5"&&test[6]==="100");
 const light=path.resolve("exports/V4.6.1/履约进度/index.html");
 if(fs.existsSync(light)){
   await c.send("Page.navigate",{url:pathToFileURL(light).href});await sleep(220);
   await wait(c,"document.querySelector('strong')&&!!window.ClickPresenter?.motion");
   const vals=await ev(`(()=>{const a=[],m=ClickPresenter.motion;for(const i of [0,1,2,3,4,2,0]){m.seek(1,i,54);a.push(document.querySelector('strong').textContent)}m.close();return a})()`);
   assert.deepEqual(vals,["38%","52%","68%","84%","100%","68%","38%"]);
   for(const [fn,value] of [["next","52%"],["next","68%"],["prev","52%"]]){
     await ev("ClickPresenter."+fn+"();true");await sleep(1020);assert.equal(await ev("document.querySelector('strong').textContent"),value)
   }
 }
 assert.equal(c.events.filter(e=>e.method==="Runtime.exceptionThrown").length,0);
 console.log("PASS cues, trigger crossing, reduced, rapid, E/M, HTML export");
});
