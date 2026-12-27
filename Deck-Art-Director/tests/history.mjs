// Actual offline deck, new browser profile. Only the private test copy is ever replaced.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { withBrowser, sleep } from "../scripts/edge.mjs";

const dest = ".tmp/history";
const index = dest + "/index.html";
// --http exercises the workbench-style transport. Keep the real file test as the default.
const address = (origin, filename) => process.argv.includes("--http")
  ? origin + "/" + encodeURIComponent(path.basename(filename))
  : pathToFileURL(path.resolve(filename)).href;
fs.mkdirSync(dest, { recursive: true });
for (const file of ["assets", "index.html", "runtime"]) {
  fs.cpSync(file === "runtime" ? file : "decks/deep-sonar/" + file, dest + "/" + file, {recursive:true});
}
await withBrowser(dest, async (c, origin) => {
  c.ws.addEventListener("message", ({data}) => {
    const {method,params} = JSON.parse(data);
    if (method === "Page.javascriptDialogOpening" && params.type === "beforeunload")
      void c.send("Page.handleJavaScriptDialog",{accept:true});
  });
  const ev = s => c.eval(s);
  const run = s => ev(s + ";true");
  const check = async condition => {
    if (await ev("!!(" + condition + ")")) return;
    throw Error(condition + " " + JSON.stringify(await ev(`[editor.historyIndex, editor.undoStack.length, editor.hasUnsavedChanges(),
      editor.sourceFingerprint, editor.savedFingerprint, editor.controls.confirmModal.hidden,
      g('Draft').textContent, g('Status').textContent, m.inspect(), title.innerHTML, title.dataset.fx, editor.toast.textContent]`)));
  };
  const wait = async condition => {
    for (let i=0; i<80; i++) { if (await ev(condition)) return; await sleep(80); }
    throw Error("timeout " + condition);
  };
  async function visit(filename = index) {
    await c.send("Page.navigate", {url: address(origin, filename)});
    await sleep(240);
    await wait("!!window.ClickPresenter?.motion && !!window.editor");
    await attach();
  }
  async function attach() {
    await run(`Object.assign(window, {
      m:ClickPresenter.motion, g:id=>document.getElementById("dm"+id),
      title:document.querySelector(".shot1 h1"), side:document.querySelector(".shot3 .field"),
      canvas:document.querySelector(".shot3 .field canvas"),
      draft:()=>JSON.parse(localStorage.getItem(editor.storageKey)),
      hit:id=>g(id).click(), set:(id,v,t='change')=>{g(id).value=v;g(id).dispatchEvent(new Event(t,{bubbles:true}))},
      shake:()=>JSON.parse(side.dataset.dadShake), openShake:()=>g("Layers").querySelector("[data-kind=shake]").click(),
      editTitle:v=>{editor.select(title);editor.controls.text.value=v;editor.controls.text.dispatchEvent(new Event("change"))}
    })`);
  }
  async function key(letter, modifiers=2) {
    const params={key:letter,code:"Key"+letter.toUpperCase(),windowsVirtualKeyCode:letter.toUpperCase().charCodeAt(0),modifiers};
    for(const type of ["keyDown","keyUp"]) await c.send("Input.dispatchKeyEvent", {type,...params});
  }
  const screenshot = async name => fs.writeFileSync(dest+"/"+name+".jpg",Buffer.from((await c.send("Page.captureScreenshot",{format:"jpeg",quality:94})).data,"base64"));
  const noErrors = () => assert.deepEqual(c.events.filter(e=>e.method==="Runtime.exceptionThrown").map(e=>e.params.exceptionDetails.exception?.description),[]);
  await c.send("Emulation.setDeviceMetricsOverride",{width:1440,height:900,deviceScaleFactor:1,mobile:false});
  await visit();
  await run("m.seek(3,0,93);openShake();set('Value-duration',2.5,'input');hit('Try');m.frame(100)");
  await check("shake().duration===2.5 && !draft() && !editor.hasUnsavedChanges()");
  await key("s");
  await check("!g('Insert').hidden && !draft() && !editor.savingHtml");
  await run("hit('Back');m.seek(1,0,20);m.close()");
  await key("e",0);
  await sleep(140);
  await check("editor.isActive && !editor.hasUnsavedChanges()");
  await run("editTitle('深海回声')");
  await check("title.textContent==='深海回声' && editor.historyIndex===1");
  await key("e",0);
  await run("m.seek(1,0,20);set('Fx','split');m.frame(8)");
  await check("editor.historyIndex===2 && title.dataset.fx==='split' && !draft().stage.includes('translate3d') && !draft().stage.includes('data-dad-transient')");
  // A prior E text patch must not replace M's new attributes when we come back to E.
  await key("e",0); await sleep(130);
  await run("editor.presentation.showSlide(1);editor.presentation.showSlide(0)");
  await check("editor.isActive && title.isConnected && title.dataset.fx==='split' && title.textContent==='深海回声'");
  await key("z");
  await check("title.dataset.fx==='left' && editor.historyIndex===1 && !editor.controls.redo.disabled");
  await key("e",0); await sleep(80);
  await run("m.open()");
  await check("!g('Redo').disabled && editor.historyIndex===1");
  await key("y");
  await check("editor.historyIndex===2 && title.dataset.fx==='split'");
  await run("m.seek(3,0,93);openShake();set('Value-duration',2.5,'input');hit('Commit');m.frame(100)");
  await check("editor.historyIndex===3 && shake().duration===2.5 && g('Redo').disabled && !g('Undo').disabled");
  await run("g('Note').focus()");
  await c.send("Input.insertText",{text:"输入中"});
  await key("z");
  await check("g('Note').value==='' && editor.historyIndex===3");
  await run("g('Note').blur();g('Step').focus()");
  await key("z");
  await check("shake().duration===1.7 && m.inspect().page===3 && m.inspect().frame===93 && !g('Redo').disabled");
  await screenshot("shared");
  await key("z");
  await check("title.dataset.fx==='left' && m.inspect().page===1 && title.textContent==='深海回声'");
  await key("z");
  await check("title.textContent==='深海声呐' && editor.historyIndex===0 && !editor.hasUnsavedChanges() && canvas.isConnected");
  await key("y");
  await check("title.textContent==='深海回声' && editor.historyIndex===1");
  await run("m.close()");
  await key("e",0); await sleep(100);
  await run("editor.controls.undo.focus()");
  await key("z",10);
  await check("editor.historyIndex===2 && title.dataset.fx==='split'");
  await run("editor.controls.redo.click()");
  await check("editor.historyIndex===3 && shake().duration===2.5 && canvas.isConnected");
  await run("editor.controls.undo.click();editor.toggleEditMode(false);m.open()");
  await check("editor.historyIndex===2 && !g('Redo').disabled");
  await run("hit('Redo');hit('Undo');m.seek(1,0,33);set('Fx','fade');m.frame(8)");
  await check("title.dataset.fx==='fade' && g('Redo').disabled && editor.historyIndex===3");
  console.log("PASS E text, M split, shake, both panels undo/redo, native text undo and branch");
  await run("window.showSaveFilePicker=async()=>{throw new DOMException('cancel','AbortError')}");
  await key("s");
  await check("editor.hasUnsavedChanges() && g('Draft').textContent==='已取消保存' && m.inspect().frame===8");
  const before = await ev("localStorage.getItem(editor.storageKey)");
  await run("window.write=editor.writeStoredValue;editor.writeStoredValue=()=>false;set('Fx','wipe');m.frame(15)");
  await check("g('Draft').textContent.includes('草稿未保存') && editor.hasUnsavedChanges()");
  assert.equal(await ev("localStorage.getItem(editor.storageKey)"),before);
  await run("editor.writeStoredValue=write;hit('Undo')");
  await check("!editor.draftStorageWarning && title.dataset.fx==='fade'");
  // Exercise a genuine reload after a real keyboard gesture, accepting the browser's leave dialog.
  await c.send("Page.reload",{ignoreCache:true});
  await sleep(400);
  await wait("!!window.ClickPresenter?.motion && !!window.editor && !window.m");
  assert(await ev("editor.controls.confirmModal.hidden && editor.hasUnsavedChanges() && document.querySelector('.shot1 h1').dataset.fx==='fade' && document.querySelector('.shot1 h1').textContent==='深海回声'"));
  await run("ClickPresenter.motion.seek(1,0,20)");
  assert.equal(await ev("document.getElementById('dmDraft').textContent"), "已恢复本机草稿");
  await run("document.querySelector('#dmUndo').click()");
  assert(await ev("document.querySelector('.shot1 h1').dataset.fx==='left' && !editor.hasUnsavedChanges()"));
  await run("document.querySelector('#dmRedo').click()");
  console.log("PASS cancel, quota, refresh, draft recovery, single undo to opened HTML");
  await attach();
  await run(`m.seek(3,0,100);openShake();set('Value-duration',2.1,'input');hit('Commit');m.frame(98);
    window.writes=[];window.picks=0;
    window.showSaveFilePicker=async()=>{picks++;return {createWritable:async()=>({
      write:async html=>writes.push(html),close:()=>new Promise(resolve=>window.finishWrite=resolve)
    })}}`);
  await key("s");
  await wait("!!window.finishWrite");
  await check("editor.savingHtml && g('Save').disabled && writes.length===1 && m.inspect().frame===98");
  await run("m.seek(1,0,40);set('Fx','type-focus');m.frame(10);finishWrite()");
  await wait("!editor.savingHtml");
  await check(`editor.hasUnsavedChanges() && draft().stage.includes('type-focus') && !writes[0].includes('data-fx="type-focus"')`);
  await run("hit('Undo')");
  await check("!editor.hasUnsavedChanges() && g('Save').textContent==='保存 HTML'");
  await run("hit('Redo');m.close();editor.toggleEditMode(true);window.finishWrite=null;editor.select(title);editor.controls.text.focus()");
  await key("s");
  await wait("!!window.finishWrite");
  await run("finishWrite()");
  await wait("!editor.savingHtml");
  await check("picks===1 && writes.length===2 && !editor.hasUnsavedChanges()");
  const written = await ev("writes[1]");
  await run(`window.originalHandle = editor.fileHandle;
    editTitle("副本另存测试");
    window.showSaveFilePicker = async () => ({
      name: "other.html",
      createWritable: async () => ({write: async html => window.copy = html, close: async () => {}})
    })`);
  await key("s",10);
  await wait("!editor.savingHtml");
  await check("editor.hasUnsavedChanges() && window.copy?.includes('副本另存测试') && editor.fileHandle === originalHandle");
  await run(`editor.fileHandle = null;
    window.showSaveFilePicker = async () => ({createWritable: async () => ({
      write: async () => {}, close: async () => {throw new Error("disk full")}
    })})`);
  await key("s");
  await wait("!editor.savingHtml");
  await check("editor.hasUnsavedChanges() && !editor.fileHandle && editor.toast.textContent.includes('失败')");
  await run("editor.controls.undo.click(); editor.fileHandle = originalHandle");
  await check("!editor.hasUnsavedChanges()");
  await run(`editor.lastWrittenFile={size:10,lastModified:123};
    originalHandle.getFile=async()=>({size:10,lastModified:456}); editTitle("外部改稿竞争")`);
  await key("s");
  await wait("!editor.savingHtml");
  await check("editor.hasUnsavedChanges() && writes.length===2 && editor.toast.textContent.includes('其他程序')");
  await run("editor.controls.undo.click()");
  console.log("PASS save-as preserves target, failed close and external edits are not marked saved");
  assert(written.includes('data-fx="type-focus"') && !/data-dad-transient|data-dad-preview|id="dadStudio"|id="dmRedo"|--dad-progress:|data-step-shown=/.test(written));
  fs.writeFileSync(index, written);
  await run("editor.toggleEditMode(false);m.seek(1,0,47);set('Fx','fade');m.frame(7);m.close()");
  // The working file has been saved, and there's a newer unsaved edit. Reopen the
  // same filename and recover it without confusing either version for an external edit.
  const expected = await ev("draft().savedFingerprint");
  await c.send("Page.reload",{ignoreCache:true});
  await sleep(400);
  await wait("!!window.ClickPresenter?.motion && !!window.editor && !window.m");
  await attach();
  assert.equal(await ev("editor.sourceFingerprint"), expected);
  await check("editor.controls.confirmModal.hidden && title.dataset.fx==='fade' && shake().duration===2.1 && editor.hasUnsavedChanges()");
  await run("m.seek(1,0,17);hit('Undo')");
  await check("title.dataset.fx==='type-focus' && !editor.hasUnsavedChanges()");
  await run("hit('Redo');m.seek(3,0,100);window.showSaveFilePicker=undefined");
  console.log("PASS delayed write, in-flight edit, saved checkpoint, shared file handle and post-save recovery");

  const downloads = fs.mkdtempSync(path.resolve(dest,"download-"));
  await c.send("Browser.setDownloadBehavior",{behavior:"allow",downloadPath:downloads});
  await run("hit('Save')");
  await wait("!editor.savingHtml && g('Draft').textContent.includes('下载')");
  const file = path.join(downloads,'index.html');
  for(let i=0;i<80&&!fs.existsSync(file);i++) await sleep(50);
  const text = fs.readFileSync(file,"utf8");
  assert(text.includes('data-fx="fade"') && text.includes("深海回声") && !text.includes("data-dad-transient"));
  fs.copyFileSync(file,dest+"/downloaded.html");
  await check("editor.hasUnsavedChanges() && g('Draft').textContent.includes('未写回') && draft().stage.includes('fade')");
  fs.writeFileSync(index, written.replace("深海回声", "外部修改"));
  await c.send("Page.reload",{ignoreCache:true});
  await sleep(400);
  await wait("!!window.editor && !window.m");
  assert(await ev(`!editor.controls.confirmModal.hidden &&
      document.querySelector('.shot1 h1').textContent==='外部修改' &&
      localStorage.getItem(editor.storageKey).includes('深海回声')`));
  console.log("PASS external update protected, old draft retained");
  noErrors();
});

// A new profile ensures the reopened file cannot silently depend on a local draft.
await withBrowser(dest, async (c, origin) => {
  await c.send("Page.navigate",{url:address(origin, "downloaded.html")});
  for(let i=0;i<80 && !await c.eval("!!window.ClickPresenter?.motion");i++) await sleep(80);
  assert(await c.eval(`(() => {
    const title=document.querySelector(".shot1 h1"), side=document.querySelector(".shot3 .field");
    ClickPresenter.motion.seek(3,0,108);
    return !editor.hasUnsavedChanges() && title.dataset.fx==="fade" && title.textContent==="深海回声" &&
      JSON.parse(side.dataset.dadShake).duration===2.1 && side.style.scale!=="" && !!side.querySelector("canvas");
  })()`));
  assert(!c.events.some(e=>e.method==="Runtime.exceptionThrown"));
  console.log("PASS real browser download, clean offline reopen and animated playback");
});

// Check that leaving E reapplies the presenter step without storing it in the draft.
const stepped = fs.readFileSync(dest + "/downloaded.html", "utf8").replace('<p class="mono" data-fx=', '<p data-step="1" class="mono" data-fx=');
fs.writeFileSync(dest + "/stepped.html", stepped);
await withBrowser(dest, async (c, origin) => {
  await c.send("Page.navigate",{url:address(origin, "stepped.html")});
  for(let i=0;i<80 && !await c.eval("!!window.ClickPresenter?.motion");i++) await sleep(80);
  await c.eval(`(() => {
    const m=ClickPresenter.motion;
    m.seek(1,1,11);
    const fx=document.getElementById("dmFx");
    fx.value="wipe";fx.dispatchEvent(new Event("change"));
    m.close();editor.toggleEditMode(true);
    editor.undo();editor.redo();editor.toggleEditMode(false);
  })()`);
  await sleep(120);
  assert(await c.eval(`document.querySelector('[data-step="1"]').dataset.stepShown==="true" &&
    document.querySelector('[data-step="1"]').dataset.fx==="wipe" &&
    !JSON.parse(localStorage.getItem(editor.storageKey)).stage.includes("data-step-shown")`));
  assert(!c.events.some(e=>e.method==="Runtime.exceptionThrown"));
  console.log("PASS presenter step visibility and clean draft");
});
