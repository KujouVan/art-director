// Browser regression: copies of real decks. No source presentation is saved over.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {pathToFileURL} from "node:url";
import {withBrowser,sleep} from "../scripts/edge.mjs";
const out=".tmp/p2";
for(const [from,name] of [["decks/tide-atlas","tide"],["exports/V4.6.1/履约进度","contract"],["decks/deep-sonar","sonar"]]){
 const d=out+"/"+name;fs.mkdirSync(d,{recursive:true});
 for(const dir of ["assets","runtime"])fs.cpSync(dir==="runtime"?dir:from+"/"+dir,d+"/"+dir,{recursive:true});
 let html=fs.readFileSync(from+"/index.html","utf8");
 if(!html.includes("runtime/dad-cues.js"))html=html.replace('<script src="runtime/motion-engine','<script src="runtime/dad-cues.js"></script>\n  <script src="runtime/motion-engine');
 if(!html.includes("runtime/motion-links.js"))html=html.replace('<script src="runtime/motion-studio','<script src="runtime/motion-links.js"></script>\n  <script src="runtime/motion-studio');
 fs.writeFileSync(d+"/index.html",html);
}
await withBrowser("runtime",async c=>{
 const ev=s=>c.eval(s),run=s=>ev(s+";true");
 const wait=async s=>{for(let i=0;i<100;i++){if(await ev(s))return;await sleep(80)}throw Error("timeout "+s)};
 const shot=async name=>fs.writeFileSync(out+"/"+name+".jpg",Buffer.from((await c.send("Page.captureScreenshot",{format:"jpeg",quality:94})).data,"base64"));
 await c.send("Emulation.setDeviceMetricsOverride",{width:1480,height:930,deviceScaleFactor:1,mobile:false});
 async function load(name,page=1,filename="index.html"){
   await c.send("Page.navigate",{url:pathToFileURL(path.resolve(out,name,filename)).href});await sleep(330);
   await wait("!!window.ClickPresenter?.motion");
   await run('window.m=ClickPresenter.motion;window.e=id=>document.getElementById("dm"+id);window.hit=id=>e(id).click();window.ch=(id,v)=>{e(id).value=v;e(id).dispatchEvent(new Event("change",{bubbles:true}))};window.val=(id,v)=>{e(id).value=v;e(id).dispatchEvent(new Event("input",{bubbles:true}))};window.layer=(kind,i=0)=>e("Layers").querySelectorAll("[data-kind="+kind+"]")[i].click();window.slide=document.querySelectorAll("deck-stage>section")['+(page-1)+'];m.seek('+page+',0,92);window.member=txt=>ch("Member",[...e("Member").options].find(o=>o.textContent.includes(txt)).value)');
 }
 const check=async s=>assert(await ev("!!("+s+")"),s+" "+JSON.stringify(await ev("[e('Advice').textContent,e('Hint').textContent,e('Timing')?.textContent,e('Layers').textContent]")));
 if(process.argv[2]){
   await c.send("Page.navigate",{url:process.argv[2]+"/api/studio/atlas/decks/deep-sonar/index.html"});
   await wait("!!window.ClickPresenter?.motion&&!!window.DadLinks");
   await run("ClickPresenter.motion.seek(1,0,128);document.querySelector('#dmLayers [data-kind=group]').click()");
   assert.equal(await ev("document.querySelectorAll('#dmMembers button').length"),3);
   const pt=await ev("(()=>{const r=document.querySelector('.shot1 .num').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()");
   for(const type of ["mousePressed","mouseReleased"])await c.send("Input.dispatchMouseEvent",{...pt,type,button:"left",clickCount:1});
   assert.equal(await ev("document.querySelector('#dmRole').value"),"number");
   await run("document.querySelector('#dmBack').click();ClickPresenter.motion.close()");
   console.log("PASS workbench link, member selection by stage pointer");
 }
 await load("tide",2);
 await shot("inventory");
 await run("window.can=slide.querySelector('canvas[data-dad-scene]');window.orig=can.dataset.dadScene;window.rows=()=>JSON.parse(can.dataset.dadScene);layer('scene',1)");
 await check("e('Value-count').value=== '95' && e('Value-color').value==='#bcf0ff'");
 await run("val('Value-count',77);hit('Try');m.frame(90)");
 await check("rows()[1].count===77");
 await shot("layer");
 await run("hit('Back')");await check("can.dataset.dadScene===orig");
 await run("layer('scene',1);val('Value-count',77);hit('Commit');m.frame(90)");
 await check("rows()[1].count===77&&[0,2].every(i=>JSON.stringify(rows()[i])===JSON.stringify(JSON.parse(orig)[i]))");
 await run("layer('scene',1);hit('Duplicate')");
 await check("rows().length===4&&rows()[2].count===77");
 await run("layer('scene',1);hit('Delete');hit('Delete')");
 await check("rows().length===3");await run("hit('Undo');hit('Undo');hit('Undo')");
 await check("can.dataset.dadScene===orig");
 console.log("PASS layer read, preview, edit, duplicate, remove, atomic undo");
 await load("sonar");
 await run("window.orig=slide.dataset.dadProgress;layer('group')");
 await check("e('Members').childElementCount===3 && e('Ramp').value==='54'");
 await run("member('声呐扫描');ch('Trigger','charge')");
 await check("e('Timing').textContent.includes('3.877')");
 await run("hit('Try');m.frame(246)");
 await check("slide.querySelector('.field').style.translate && slide.querySelector('.num').textContent==='100%'");
 await run("window.snap=()=>[slide.querySelector('.field').style.translate,slide.querySelector('.num').textContent,slide.querySelector('circle').style.strokeDashoffset,slide.querySelector('.fill').style.clipPath].join('|');window.before=snap();m.frame(130);m.frame(246)");
 await check("before===snap()");
 await run("m.frame(175);e('Timing').scrollIntoView({block:'center'})");
 await shot("binding");await run("hit('Back')");
 await check("slide.dataset.dadProgress===orig&&!slide.querySelector('[data-dad-shake]')");
 await run("layer('group');member('声呐扫描');ch('Trigger','charge');val('Threshold',3);hit('Commit')");
 await check("e('Advice').textContent.includes('阈值')&&!slide.querySelector('[data-dad-shake]')");
 await run("val('Threshold',84);hit('Commit');m.frame(246)");
 await check("JSON.parse(slide.querySelector('.field').dataset.dadShake).at===84");
 fs.writeFileSync(out+"/sonar/saved.html",await ev("m.cleanHTML()"));
 await run("hit('Undo')");await check("slide.dataset.dadProgress===orig&&!slide.querySelector('[data-dad-shake]')");
 await load("sonar",1,"saved.html");
 await run("layer('shake');val('Value-strength',23);hit('Commit')");
 await check("JSON.parse(slide.querySelector('.field').dataset.dadShake).at===84");
 await run("layer('shake');hit('Duplicate');ch('CopyTo',[...e('CopyTo').options].find(o=>o.textContent.includes('深海声呐')).value);hit('Commit');m.frame(234)");
 await check("slide.querySelectorAll('[data-dad-shake]').length===2&&JSON.parse(slide.querySelector('h1').dataset.dadShake).at===84");
 await run("hit('Undo');layer('shake');hit('Delete');hit('Delete')");
 await check("!slide.querySelector('[data-dad-shake]')&&slide.querySelector('.field').style.translate===''");
 await run("hit('Undo');layer('group');hit('Unlink');hit('Commit')");
 await check("!slide.querySelector('[data-dad-shake]')&&slide.querySelector('.num').textContent==='100%'");
 console.log("PASS synchronized seek, unreachable threshold rejection, reopen & retaining threshold");
 await load("contract");
 await run("window.orig=slide.outerHTML;layer('group');ch('PreviewStep','2');m.frame(55)");
 await check("slide.querySelector('strong').textContent==='68%'&&slide.querySelector('b').textContent==='850'");
 await run("hit('Back');layer('group');val('Stops','38, 52, 70, 84, 100');ch('PreviewStep','2');m.frame(55)");
 await check("slide.querySelector('strong').textContent==='70%'");await shot("contract");
 await run("hit('Commit');m.frame(55)");await check("slide.querySelector('strong').textContent==='70%'");
 await run("hit('Undo');m.seek(1,2,55)");await check("slide.querySelector('strong').textContent==='68%'");
 await run("layer('group');hit('Unlink');hit('Commit')");
 await check("!slide.hasAttribute('data-dad-progress')&&!slide.querySelector('[data-dad-bind]')&&e('Step').length===1");
 await run("hit('Undo');m.seek(1,0,0);layer('group');hit('Unlink');hit('Commit');hit('Link');member('100%');ch('Role','number');member('track');ch('Role','bar');hit('Commit');m.frame(90)");
 await check("slide.querySelector('strong').textContent==='50%'&&slide.querySelector('.track').style.clipPath.includes('50%')");
 await run("layer('group');member('track');ch('Role','scale');ch('Trigger','impact');hit('Commit')");
 await check("e('Advice').textContent.includes('不同对象')");
 await run("hit('Back');m.close();slide.innerHTML='<div id=outer><b id=measure>100</b><span id=point>⦿</span><i id=ping></i><div id=other data-dad-progress><b data-dad-bind=number>60</b></div></div>';m.seek(1,0,1);layer('group')");
 await check("!e('Member').textContent.includes('other')&&!e('Member').textContent.includes('60')");
 await run("member('measure');ch('Role','number');member('point');ch('Role','x');val('Bind-to',350);member('ping');ch('Role','pulse');val('Bind-at',45);hit('Try');m.frame(90)");
 await check("slide.querySelector('#measure').textContent==='50'&&slide.querySelector('#point').style.translate.startsWith('175px')&&Number(slide.querySelector('#ping').style.scale)>1");
 await run("hit('Back')");
 await check("!slide.querySelector('#measure').dataset.dadBind&&slide.querySelector('#other [data-dad-bind]')");
 console.log("PASS steps, edit, unlink, new group & simultaneous numeric/bar output");
});



