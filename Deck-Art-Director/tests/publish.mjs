import {withBrowser,sleep} from "../scripts/edge.mjs";
import fs from "node:fs";
import path from "node:path";
import {pathToFileURL} from "node:url";
import assert from "node:assert/strict";
const dir = ".tmp/publish-test";
fs.mkdirSync(dir,{recursive:true});
const downloads = fs.mkdtempSync(path.resolve(dir,"offline-"));
console.log("downloads",downloads);
const sources = {sonar:"decks/deep-sonar", music:"exports/成品导出/落日超频-可编辑工程"};
const local = file => pathToFileURL(path.resolve(file)).href;
const wait = async (fn, what) => {
  for(let i=0;i<200;i++) {if(await fn())return;await sleep(80)}
  throw Error("timeout " + what);
};
const errors = c => c.events.filter(x=>x.method==="Runtime.exceptionThrown").map(x=>x.params.exceptionDetails.exception?.description?.slice(0,280));
const click = async (c, selector) => {
  const pos = await c.eval(`(()=>{const b=document.querySelector('${selector}');b.scrollIntoView({block:"nearest",inline:"nearest"});const r=b.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
  for (const type of ["mousePressed","mouseReleased"]) await c.send("Input.dispatchMouseEvent",{...pos,type,button:"left",clickCount:1});
};
async function exportFile(name, fromDisk=false, setup="") {
  const folder = path.resolve(dir,name);
  fs.mkdirSync(folder,{recursive:true});
  for(const file of ["assets", "runtime", "index.html"]) fs.cpSync(file==="runtime"?file:path.join(sources[name],file),path.join(folder,file),{recursive:true});
  const entry=path.join(folder,"index.html");
  fs.writeFileSync(entry,fs.readFileSync(entry,"utf8").replace(/<title>.*?<\/title>/,
    "<title>"+(name==="sonar"?"深海声呐":name==="local"?"本地导出":"落日超频")+"</title>"));
  return withBrowser(folder,async(c,origin)=>{
    const ev = s=>c.eval(s);
    const run = s=>ev(s+";true");
    const previous = fs.readdirSync(downloads);
    await c.send("Browser.setDownloadBehavior",{behavior:"allow",downloadPath:downloads});
    await c.send("Emulation.setDeviceMetricsOverride",{width:1440,height:900,deviceScaleFactor:1,mobile:false});
    await c.send("Page.navigate",{url:fromDisk?local(folder+"/index.html"):origin+"/index.html"});
    await wait(()=>ev("!!window.ClickPresenter?.motion && !!window.editor"),"mount");
    await run("window.m=ClickPresenter.motion;window.g=id=>document.getElementById('dm'+id);"+(setup||"m.seek(1,0,23)"));
    const usingM = await ev("m.active");
    if (fromDisk) {
      await run("window.showDirectoryPicker=undefined");
      await c.send("Page.setInterceptFileChooserDialog",{enabled:true});
    }
    const before = await ev("[editor.historyIndex,editor.hasUnsavedChanges(),m.inspect().frame]");
    const btn = usingM ? "#dmPublish" : "#publishBtn";
    await sleep(200);
    fs.writeFileSync(path.join(dir,name+"-tools.jpg"),Buffer.from((await c.send("Page.captureScreenshot",{format:"jpeg",quality:86})).data,"base64"));
    await click(c,btn);
    if(fromDisk){
      await wait(()=>c.events.some(x=>x.method==="Page.fileChooserOpened"),"choose folder");
      const event=c.events.find(x=>x.method==="Page.fileChooserOpened").params;
      console.log("folder",event);
      await c.send("DOM.setFileInputFiles",{backendNodeId:event.backendNodeId,files:[folder]});
    }
    await wait(()=>ev("editor.publishing===false"),"download");
    console.log(name, await ev("[editor.toast.textContent, g('Draft').textContent]"),errors(c));
    assert.deepEqual(await ev("[editor.historyIndex,editor.hasUnsavedChanges(),m.inspect().frame]"),before);
    const latest=()=>fs.readdirSync(downloads).find(n=>n.endsWith(".html")&&!previous.includes(n));
    await wait(latest,"file");
    const file=path.join(downloads,latest());
    const text=fs.readFileSync(file,"utf8");
    assert(!/id="dadStudio"|id="editorShell"|window\.DadControls|HtmlDeckEditor|window\.DeckMotionStudio|dadEditBtn|dadMotionBtn|data-dad-transient=|data-dad-preview=|data-html-deck-editor-runtime=|<script[^>]* src=|<link[^>]*stylesheet|editor\.storageKey|dmPublish/.test(text));
    console.log("PASS export",name,path.basename(file),text.length);
    return file;
  });
}
const sonar = await exportFile("sonar");
const hasMusicFixture = fs.existsSync(sources.music+"/index.html");
if (!hasMusicFixture) sources.local = sources.sonar;
const music = await exportFile(hasMusicFixture ? "music" : "local", true, "editor.toggleEditMode(true)");
async function play(file,name) {
  await withBrowser(downloads, async c=>{
    const ev=s=>c.eval(s);
    const key=async k=>{
      for(const type of ["keyDown","keyUp"])await c.send("Input.dispatchKeyEvent",{type,key:k,code:k.length===1?"Key"+k.toUpperCase():k});
    };
    const url=local(file);
    await c.send("Network.enable");
    await c.send("Network.setBlockedURLs",{urls:["http://*","https://*"]});
    await c.send("Page.addScriptToEvaluateOnNewDocument",{source:`
      window.__audio=[];window.__draftAccess=[];
      for(const op of ["getItem","setItem","removeItem"]){
        const base=Storage.prototype[op];
        Storage.prototype[op]=function(...args){window.__draftAccess.push(args[0]);return base.apply(this,args)};
      }
      const play=HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play=function(){ window.__audio.push(this); return play.call(this) };`});
    await c.send("Page.navigate",{url});
    await wait(()=>ev("!!window.ClickPresenter?.hasGsap"),"player").catch(e=>{console.log(errors(c));throw e});
    await ev("document.fonts.ready.then(()=>true)");
    await key("e");await key("m");await sleep(120);
    assert(await ev(`!window.editor && !window.HtmlDeckEditor && !window.DeckMotionStudio && !window.DadControls &&
      !window.DadLinks && !window.DeckPublish && !ClickPresenter.motion && !window.JSZip && !window.jspdf &&
      !document.querySelector('#dadStudio,#editorShell,#dadEditBtn,#dadMotionBtn,[contenteditable]') &&
      document.querySelectorAll('script[src], link[rel=stylesheet]').length===0`));
    assert(await ev("[...document.fonts].some(f=>f.status==='loaded') && ![...document.fonts].some(f=>f.status==='error')"));
    await key("g");await sleep(60);
    assert(await ev("document.querySelector('.dad-overview').dataset.open==='true'"));
    await key("g");await key("p");
    const canvas="document.querySelector('section[data-deck-active] canvas')";
    if(name==="sonar"){
      await key("ArrowRight");await sleep(670);
      await key("ArrowRight");await sleep(750);
      assert.equal(await ev("document.querySelector('deck-stage').index"),2);
      await key("p");
    }
    if (name==="music"){
      await wait(()=>ev("!!__audio[0] && __audio[0].currentTime > .05 && !__audio[0].paused"),"audio");
      assert(await ev("__audio[0].src.startsWith('data:audio/wav;base64,') && __audio[0].duration>9"));
    }
    await ev("window.compare=()=>"+canvas+".toDataURL('image/jpeg',.65);window.startImage=compare();true");
    await sleep(1250);
    assert(await ev("startImage!==compare() && compare().length>25000"));
    // Shot clocks are finite. On the actual file wait until they have finished,
    // then sample again without replaying, navigating or using the M timeline.
    const completed=()=>ev("document.querySelector('section[data-deck-active]').style.getPropertyValue('--dad-progress')==='1'");
    await wait(completed,"end of shot");
    await sleep(900);
    await ev("startImage=compare();true");
    await sleep(1420);
    assert(await completed());
    assert(await ev("startImage!==compare()"),name+" froze after its entrance");
    if(name==="music") assert(await ev("__audio.length===1 && __audio[0].ended"));
    console.log("PASS playing after 100%", name);
    fs.writeFileSync(path.join(dir,name+"-play.jpg"),Buffer.from((await c.send("Page.captureScreenshot",{format:"jpeg",quality:87})).data,"base64"));
    assert.deepEqual(await ev("window.__draftAccess"),[]);
    const external = c.events.filter(e=>e.method==="Network.requestWillBeSent").map(e=>e.params.request.url.split("#")[0]).filter(x=>x!==url&&!/^(data|blob):/.test(x));
    assert.deepEqual(external,[]);
    assert.deepEqual(errors(c),[]);
    console.log("PASS offline playback",name,await ev("[document.fonts.size,ClickPresenter.getStats().totalSlides,__audio[0]?.currentTime||0]"));
  });
}
await play(sonar,"sonar");
await play(music,hasMusicFixture ? "music" : "sonar");

// This fixture exercises editor-only layers, nested styles and step/autoplay.
// No copy of the project or the original files is present next to the result.
const fixture = path.join(dir,"fixture");
fs.mkdirSync(fixture+"/assets/media",{recursive:true});
fs.cpSync("runtime",fixture+"/runtime",{recursive:true});
const html = fs.readFileSync(sources.sonar+"/index.html","utf8");
fs.writeFileSync(fixture+"/index.html", html.slice(0,html.indexOf("<deck-stage")).replace(/<title>.*?<\/title>/,"<title>图层测试</title>")+
  `<deck-stage id="deckStage" width="1920" height="1080" data-playback="auto" data-hold="1.3">
  <section class="slide" data-label="一"><h1 data-fx="left">首屏标题</h1>
    <div class="texture" style="width:240px;height:120px"></div>
    <img class="icon" src="assets/media/蓝色 图标.svg" srcset="assets/media/蓝色%20图标.svg 1x" width="120">
    <p data-step="1">继续</p></section>
  <section class="slide" data-label="二"><h2>终点</h2></section></deck-stage>
  <script id="speaker-notes" type="application/json">["私有备注"]</script>`+
  html.slice(html.indexOf("</deck-stage>")+13).replace('<script src="assets/hold.js"></script>',"").replace('<script src="assets/sonar.js"></script>',""));
fs.writeFileSync(fixture+"/assets/fonts.css",'@import url("media/texture.css");');
fs.writeFileSync(fixture+"/assets/media/texture.css",'.texture {background:url("蓝色 图标.svg") center/cover}');
fs.writeFileSync(fixture+"/assets/media/蓝色 图标.svg",'<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><circle fill="blue" cx="20" cy="20" r="19"/></svg>');
const edited = await withBrowser(fixture,async(c,origin)=>{
  const ev=s=>c.eval(s);
  const run=s=>ev(s+";true");
  await c.send("Browser.setDownloadBehavior",{behavior:"allow",downloadPath:downloads});
  await c.send("Page.navigate",{url:origin+"/index.html"});
  await wait(()=>ev("!!window.ClickPresenter?.motion"),"editor");
  await run("window.m=ClickPresenter.motion;window.g=id=>document.getElementById('dm'+id);m.seek(1,0,13);g('Atlas').click();g('Try').click();g('Publish').click()");
  assert(await ev("!g('Insert').hidden && !editor.publishing && g('Draft').textContent.includes('请先')"));
  await run("g('Back').click();m.close();editor.toggleEditMode(true);editor.addText();editor.controls.text.value='已应用标题';editor.controls.text.dispatchEvent(new Event('change'));editor.addShape('circle')");
  await sleep(190);
  await run("window.icon=document.querySelector('img.icon');window.old=icon.getAttribute('src');icon.src='assets/missing.png'");
  const initial=await ev("[editor.historyIndex,editor.hasUnsavedChanges()]");
  const before=fs.readdirSync(downloads);
  assert.match(await ev("editor.exportStandalone()"), /missing\.png/);
  assert.deepEqual(fs.readdirSync(downloads),before);
  await run("icon.setAttribute('src',old)");
  assert.match(await ev("editor.exportStandalone()"), /已请求下载/);
  assert.deepEqual(await ev("[editor.historyIndex,editor.hasUnsavedChanges()]"),initial);
  const latest=()=>fs.readdirSync(downloads).find(n=>n.endsWith(".html")&&!before.includes(n));
  await wait(latest,"fixture file");
  const file=path.join(downloads,latest());
  const text=fs.readFileSync(file,"utf8");
  assert(text.includes("已应用标题") && !text.includes("私有备注") && !text.includes("assets/media/") && text.includes("dadEntryRise"));
  assert(await ev("editor.buildExportHtml().includes('runtime/html-deck-editor.js') && !editor.buildExportHtml().includes('standalone-export.js')"));
  assert.deepEqual(errors(c),[]);
  console.log("PASS trial blocked, incomplete export stopped, draft state intact, editable save retained");
  return file;
});
await withBrowser(downloads,async c=>{
  const ev=s=>c.eval(s);
  await c.send("Page.navigate",{url:local(edited)});
  await wait(()=>ev("!!window.ClickPresenter?.autoplay"),"autoplay");
  assert(await ev(`document.querySelector('img.icon').naturalWidth===40 &&
    getComputedStyle(document.querySelector('.texture')).backgroundImage.includes('data:image/svg+xml') &&
    document.querySelector('[data-dad-entry="Rise"]').textContent==='已应用标题' &&
    getComputedStyle(document.querySelector('[data-dad-entry="Rise"]')).animationName==='dadEntryRise' &&
    document.querySelector('[data-dad-entry="Scale"]')!==null`));
  await wait(()=>ev(`!document.querySelector('[data-dad-entry="Rise"]').getAnimations().length`),"finished entrance");
  await ev("ClickPresenter.replay();true");
  assert(await ev(`document.querySelector('[data-dad-entry="Rise"]').getAnimations().some(a=>a.animationName==="dadEntryRise")`));
  await wait(()=>ev("!!document.querySelector('[data-step-shown]')"),"visible step");
  await wait(()=>ev("document.querySelector('deck-stage').index===1"),"automatic advance");
  assert.deepEqual(errors(c),[]);
  console.log("PASS step, autoplay, custom E entrance, inline images, srcset and CSS imports");
});