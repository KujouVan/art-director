// Optional integration check using the existing frontend test dependency.
import assert from "node:assert/strict"
import { createRequire } from "node:module"
import { pathToFileURL } from "node:url"
const require = createRequire(new URL("../PPT-Art-Director/frontend/package.json", import.meta.url))
const { chromium } = require("playwright-core")
const [home, id, release] = process.argv.slice(2)
const browser = await chromium.launch({channel:"msedge", headless:true})
try {
  const ctx = await browser.newContext({viewport:{width:1280,height:800}})
  ctx.setDefaultTimeout(9000)
  const desk = await ctx.newPage()
  await desk.goto(home)
  const projects = await desk.evaluate(() => fetch("/api/studio/list").then(res=>res.json()))
  assert.ok(projects.items.some(row=>row.id===id && row.title==="深海声呐"))
  const read = await ctx.newPage()
  await read.goto(home + "api/studio/play/" + id)
  assert.notEqual(new URL(read.url()).origin, new URL(home).origin)
  assert.equal(await read.locator("section h1").first().textContent(), "声呐验证")
  assert.equal(await read.locator("section h1").first().getAttribute("data-fx"), "wipe")
  console.log("PASS workbench and separate viewer read WebView2 v2")
  const open = async () => {
    const tab = await ctx.newPage()
    const result = await desk.evaluate(id=>fetch("/api/studio/edit",{
      method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({id})
    }).then(res=>res.json()),id)
    assert.equal(result.revision,2)
    // Do not log the URL of the write-capable session.
    try { await tab.goto(result.url) } catch { throw Error("editor navigation failed") }
    await tab.waitForFunction(()=>window.editor?.isActive && !location.hash.includes("edit="))
    return tab
  }
  const primary = await open()
  const old = await open()
  async function edit(tab, title) {
    await tab.evaluate(title=>{
      editor.select(document.querySelector("section h1"))
      editor.controls.text.value=title
      editor.controls.text.dispatchEvent(new Event("change"))
    },title)
    await tab.waitForFunction(()=>editor.hasUnsavedChanges())
    const response = tab.waitForResponse(res=>res.url().endsWith("/save"))
    await tab.keyboard.press("Control+s")
    return response
  }
  const ok = await edit(primary,"浏览器接力")
  assert.equal(ok.status(),200)
  assert.equal((await ok.json()).revision,3)
  assert.equal((await edit(old,"过期编辑")).status(),409)
  assert.ok(await old.evaluate(()=>editor.hasUnsavedChanges()))
  console.log("PASS browser Ctrl+S v3, stale save blocked with 409")
  const offline = await ctx.newPage()
  const remote = []
  offline.on("request",r=>{ if (/^https?:/.test(r.url())) remote.push(new URL(r.url()).origin) })
  await ctx.setOffline(true)
  await offline.goto(pathToFileURL(release).href)
  await offline.waitForFunction(()=>window.ClickPresenter?.hasGsap)
  assert.equal(await offline.locator("section h1").first().textContent(),"声呐验证")
  await offline.keyboard.press("e")
  await offline.keyboard.press("m")
  assert.ok(await offline.evaluate(()=>!window.editor && !window.ClickPresenter.motion &&
    !document.querySelector("#editToggle,#dadStudio,#editorShell") && !window.m4Desktop))
  const canvas = ()=>offline.evaluate(()=>document.querySelector("section[data-deck-active] canvas").toDataURL("image/jpeg",.15))
  const a=await canvas()
  await offline.waitForTimeout(590)
  assert.notEqual(a===await canvas(),true)
  assert.deepEqual(remote,[])
  console.log("PASS offline single HTML animates, E/M absent, no network")
} finally { await browser.close() }
