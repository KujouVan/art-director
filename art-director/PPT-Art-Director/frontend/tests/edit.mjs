import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { chromium } from 'playwright-core'

const [, , port, id] = process.argv
const data = process.env.PAD_DATA
assert(/^[0-9]+$/.test(port) && /^w-[0-9a-f]{16}$/.test(id))
assert(/[\\/]test-artifacts[\\/]edit-test-/.test(data))
const origin = 'http://127.0.0.1:' + port
const api = origin + '/api/studio/'
const project = path.join(data, 'studio-projects', id)
const read = () => fs.readFileSync(path.join(project, 'published', 'index.html'), 'utf8')
const record = () => JSON.parse(fs.readFileSync(path.join(project, 'record.json'), 'utf8'))
assert.equal((await (await fetch(origin+'/api/version')).json()).root, data)
const browser = await chromium.launch({channel:process.env.AD_BROWSER || 'msedge', headless:true})
const context = await browser.newContext({viewport:{width:1366,height:860}, acceptDownloads:true})
context.setDefaultTimeout(12000)
const errors = []
context.on('page', page => page.on('pageerror', error => errors.push(error.message)))
await context.route('**/*', r => r.request().url().startsWith('http://127.0.0.1:') ? r.continue() : r.abort())
const home = await context.newPage()
const modal = home.locator('#editor-body')
const heading = page => page.locator('section.slide h1').first()
async function setTitle(page, text) {
  await page.evaluate(value => {
    const editor = window.editor
    editor.select(document.querySelector('section.slide h1'))
    editor.controls.text.value = value
    editor.controls.text.dispatchEvent(new Event('change'))
    if (!editor.hasUnsavedChanges()) throw Error('Title change not registered')
  }, text)
}
async function openEditor() {
  await home.locator('.selected-project').getByRole('button',{name:'编辑并保存',exact:true}).click()
  const [page] = await Promise.all([
    context.waitForEvent('page'),
    modal.getByRole('link',{name:/信任并打开/}).click()
  ])
  await page.waitForFunction(() => window.editor?.isActive && window.ClickPresenter?.motion)
  assert(!page.url().includes('#edit=') && !page.url().startsWith(origin+'/'))
  return page
}
async function save(page, expected = 200) {
  const [response] = await Promise.all([
    page.waitForResponse(r => new URL(r.url()).pathname === '/save'),
    page.keyboard.press('Control+s'),
  ])
  const result = await response.json()
  assert.equal(response.status(),expected,JSON.stringify(result))
  await page.waitForFunction(() => !window.editor.savingHtml)
  return result
}
async function copy(page, filename) {
  const [download] = await Promise.all([page.waitForEvent('download'),page.keyboard.press('Control+Shift+s')])
  await download.saveAs(path.join(data,filename+'.zip'))
  assert(await page.evaluate(() => window.editor.hasUnsavedChanges()))
}
try {
  await home.goto(origin)
  await home.locator('.ad-tile[data-key="'+id+'"] .ad-title').click()
  const tab = await openEditor()
  const old = await openEditor()
  const original = read()
  await setTitle(tab, '另存测试')
  await copy(tab,'copy')
  assert.equal(read(),original)
  await setTitle(tab, '现场手改')
  let sent, resume
  const started = new Promise(resolve => { sent = resolve })
  const gate = new Promise(resolve => { resume = resolve })
  await tab.route('**/save', async route => {
    sent()
    await gate
    await route.continue()
  }, {times:1})
  const firstWrite = save(tab)
  await Promise.race([started, firstWrite])
  await setTitle(tab, '写入期间再改')
  resume()
  assert.equal((await firstWrite).revision,2)
  assert(await tab.evaluate(() => window.editor.hasUnsavedChanges()))
  await tab.evaluate(() => window.editor.undo())
  assert(!await tab.evaluate(() => window.editor.hasUnsavedChanges()))
  assert(read().includes('现场手改') && !read().includes('data-studio-base') && !read().includes('X-Studio-Session'))
  assert(record().review_pending && !record().proof && record().rating == null)
  await setTitle(old, '过期窗口')
  await save(old,409)
  await copy(old,'late')
  assert(read().includes('现场手改') && !read().includes('过期窗口'))
  await old.close()
  console.log('PASS real E save, stale editor refused, both ZIP copies independent')
  await tab.evaluate(() => {
    window.editor.toggleEditMode(false)
    window.ClickPresenter.motion.seek(1,0,20)
    const fx=document.getElementById('dmFx')
    fx.value='wipe'
    fx.dispatchEvent(new Event('change'))
  })
  assert.equal((await save(tab)).revision,3)
  assert(read().includes('data-fx="wipe"'))
  const [show] = await Promise.all([tab.waitForEvent('download'),tab.locator('#dmPublish').click()])
  const standalone = fs.readFileSync(await show.path(), 'utf8')
  assert(standalone.includes('现场手改') && !/data-studio-base|X-Studio-Session|html-deck-editor\.js|id="editorShell"/.test(standalone))
  await tab.close()
  const fresh = await browser.newPage()
  await fresh.goto(api+'play/'+id)
  assert.equal(await heading(fresh).textContent(),'现场手改')
  assert.equal(await heading(fresh).getAttribute('data-fx'),'wipe')
  assert.equal(await fresh.evaluate(() => document.querySelector('[data-studio-base]')),null)
  assert.equal(await fresh.evaluate(async () => (await fetch('/save',{method:'POST'})).ok),false)
  await fresh.evaluate(() => window.editor.toggleEditMode(true))
  await setTitle(fresh,'普通放映只下载')
  const [previewFile] = await Promise.all([fresh.waitForEvent('download'), fresh.keyboard.press('Control+s')])
  assert(fs.readFileSync(await previewFile.path(), 'utf8').includes('普通放映只下载'))
  assert(await fresh.evaluate(() => window.editor.hasUnsavedChanges()))
  assert.equal(record().revision,3)
  await fresh.close()
  fs.writeFileSync(path.join(data,'current.zip'),Buffer.from(await (await fetch(api+'zip/'+id)).arrayBuffer()))
  console.log('PASS real M save, independent viewer export and fresh browser reopen')

  const details = home.locator('.selected-project')
  await details.getByRole('button',{name:'交给 Agent 修改'}).click()
  await modal.getByLabel('修改范围').fill('只修改第二页')
  await modal.getByRole('button',{name:'建立任务副本'}).click()
  await modal.getByRole('button',{name:'检查并应用修改'}).waitFor()
  const task = record().edit_task
  assert.equal(task.revision,3)
  const work = path.join(project,'tasks',task.id,'work')
  const file = path.join(work,'deck','index.html')
  const before = fs.readFileSync(file,'utf8')
  assert.equal(before,read())
  // Local test double for a file-capable Agent. The actual workbench rechecks the result.
  fs.writeFileSync(file,before.replace('展示两页','第二页已修改'))
  assert.notEqual(fs.readFileSync(file,'utf8'),before)
  home.on('dialog',d => d.accept())
  const [reply] = await Promise.all([
    home.waitForResponse(r => r.url()===api+'apply-edit',{timeout:180000}),
    modal.getByRole('button',{name:'检查并应用修改'}).click()
  ])
  assert.equal(reply.status(),200,await reply.text())
  assert(read().includes('现场手改') && read().includes('data-fx="wipe"') && read().includes('第二页已修改'))
  await home.locator('#editor').waitFor({state:'hidden'})
  await details.getByRole('button',{name:'版本历史'}).click()
  await modal.getByRole('button',{name:'恢复第 1 版'}).click()
  await home.locator('#editor').waitFor({state:'hidden'})
  assert.equal(read(),original)
  assert.equal(record().revision,5)
  console.log('PASS task from current revision, checked adoption, restore as r5')
  await home.reload()
  await home.locator('.ad-tile[data-key^="d-"] .ad-title').first().click()
  await details.getByRole('button',{name:'复制到工作台'}).click()
  const existing = await openEditor()
  await setTitle(existing, '旧稿副本')
  assert.equal((await save(existing)).revision,2)
  await existing.close()
  assert.deepEqual(errors,[])
  console.log('PASS protected import and edit using the bundled legacy E/M runtime')
} catch (error) {
  console.error(errors, await home.locator('#toast').textContent())
  throw error
} finally {
  await browser.close()
}
