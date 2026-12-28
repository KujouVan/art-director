import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import axe from 'axe-core'

const port = Number(process.argv[2])
const url = 'http://127.0.0.1:' + port + '/'
const folder = process.env.PAD_DATA
assert(Number.isSafeInteger(port) && port > 0 && folder && /[\\/]test-artifacts[\\/]ui-test-/.test(folder))
const version = await (await fetch(url + 'api/version')).json()
assert.equal(version.root, folder)
const browser = await chromium.launch({channel: process.env.AD_BROWSER || 'msedge', headless:true})
const page = await browser.newPage({viewport:{width:1366,height:860},reducedMotion:'no-preference'})
page.setDefaultTimeout(6500)
const errors = []
const requests = []
const first = css => page.locator(css).first()
const click = async css => first(css).click()
const wait = async css => first(css).waitFor()
const menu = key => click('.ad-tile[data-key="'+key+'"] .ad-menu-trigger')
const hidden = async css => first(css).waitFor({state:'hidden'})
const esc = async () => page.keyboard.press('Escape')
page.on('pageerror',e=>errors.push(e.message))
await page.route('**/*',route=>{
  const req = route.request()
  if (!req.url().startsWith(url)) {
    errors.push('external request: '+req.url())
    return route.abort()
  }
  if (req.method() === 'POST') {
    const path = new URL(req.url()).pathname
    requests.push(path)
    if (path === '/api/delete-project' && req.postDataJSON().project !== 'ready') return route.abort()
    if (!['/api/delete-project','/api/studio/new'].includes(path)) return route.abort()
  }
  return route.continue()
})
try {
  await page.goto(url)
  await wait('.ad-tile')
  assert.equal(await page.locator('.ad-tile').count(),3)
  await page.evaluate(axe.source)
  for (const theme of ['light','dark']) {
    assert.equal(await first('#ad-root').getAttribute('data-theme'), theme)
    const violations = await page.evaluate(async () => {
      await document.fonts.ready
      // Measure the chosen palette once the previous theme has finished fading.
      await Promise.allSettled(document.getElementById('ad-root').getAnimations({subtree:true})
        .filter(a => a instanceof CSSTransition).map(a => a.finished))
      const result = await window.axe.run(document.getElementById('ad-root'),{
        runOnly:['wcag2a','wcag2aa','wcag21a','wcag21aa']
      })
      return result.violations.map(v=>[v.id, v.nodes[0].target, v.nodes[0].failureSummary])
    })
    assert.deepEqual(violations, [])
    await click('.ad-theme')
  }
  const choices = selector => page.locator(selector + ' option').evaluateAll(rows => rows.map(n => n.value))
  assert.equal(await page.locator('.ad-settings').count(),0)
  const picker = page.waitForEvent('filechooser')
  await click('.ad-make .ad-import')
  const chooser = await picker
  assert.equal(await chooser.element().getAttribute('accept'),'.pptx')
  await chooser.setFiles([])
  await click('.ad-filters [data-kind=all]')
  await menu('ready')
  await click('.ad-option:has-text("动态设计")')
  const strategy = '#editor [aria-label=动态设计策略]'
  await wait(strategy)
  assert.deepEqual(await choices(strategy),['native','static'])
  assert.equal(await first(strategy).inputValue(),'native')
  const firstRow = '#editor .motion-row:first-child select'
  assert.deepEqual(await choices(firstRow),['static','none','native_animation'])
  await first(firstRow).selectOption('native_animation')
  await first(strategy).selectOption('static')
  assert.equal(await first(firstRow).inputValue(),'static')
  assert.equal(await first(firstRow+' [value=native_animation]').isDisabled(),true)
  await esc()
  await hidden('#editor')
  console.log('PASS: PowerPoint import, legacy strategy, native and static page controls')
  await click('.ad-tile[data-kind=html] .ad-menu-trigger')
  await wait('[role=menu]')
  assert.equal(await page.locator('.ad-danger').count(),0)
  await esc()
  await menu('busy')
  await wait('.ad-danger')
  assert.equal(await first('.ad-danger').getAttribute('aria-disabled'),'true')
  await esc()
  await menu('ready')
  await click('.ad-danger')
  await click('#editor button:has-text("取消")')
  await hidden('#editor')
  assert.deepEqual(requests,[])
  await menu('ready')
  await click('.ad-danger')
  await click('#editor-body .stop-generation')
  await hidden('#editor')
  await hidden('.ad-tile[data-key=ready]')
  await click('.ad-make .ad-create')
  await click('#studio-form [name=output][value=html]')
  await first('#studio-form [name=title]').fill('动效方案')
  await first('#studio-form [name=pages]').fill('4')
  await click('#strength-options [data-level=cinematic]')
  await click('#studio-form [type=submit]')
  await hidden('#studio-create')
  await wait('.ad-tile .ad-title:has-text("动效方案")')
  assert.equal(await first('.ad-filters [aria-pressed=true]').getAttribute('data-kind'),'html')
  await first('.ad-search input').fill('找不到')
  await wait('.ad-empty')
  await click('.ad-make .ad-create')
  await click('#studio-form [name=output][value=pptx]')
  await first('#studio-input-kind').selectOption('text')
  await first('select[name=method]').selectOption('quick')
  await first('#studio-form [name=title]').fill('初稿')
  await first('#studio-form [name=text]').fill('第一节\n内容')
  await click('#studio-form [type=submit]')
  await hidden('#studio-create')
  await wait('.ad-tile .ad-title:has-text("初稿")')
  assert.equal(await first('.ad-search input').inputValue(),'')
  assert.equal(await first('.ad-filters [aria-pressed=true]').getAttribute('data-kind'),'pptx')
  assert.deepEqual(requests,['/api/delete-project','/api/studio/new','/api/studio/new'])
  console.log('PASS: menu guards, deletion and cancellation, two project formats, accessibility')
  // Exercise the real carousel without requiring a project, canvas or network assets.
  const previewItems = ['晴川 · Clear Water','试映第二幕','年度工作计划与数据复盘汇报'].map((title,i) => ({
    id:'preview-' + i, title, output_format:'html', status:'external',
    updated_at:2000000000-i, pages:2, poster:{stamp:i+1}
  }))
  await page.route('**/api/studio/poster/preview-*/**', r => r.fulfill({
    contentType:'image/svg+xml',
    body:'<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360"><rect width="640" height="360" fill="#cbd8ec"/></svg>'
  }))
  let reveal
  const held = new Promise(resolve => { reveal = resolve })
  await page.route('**/api/studio/list', async r => {
    await held
    await r.fulfill({json:{items:previewItems,styles:[],available:true}})
  }, {times:1})
  await click('.ad-theme')
  await page.reload({waitUntil:'domcontentloaded'})
  await wait('.ad-preload .ad-loading svg')
  const createButton = first('.ad-make .ad-create')
  const beforeLoad = await createButton.boundingBox()
  reveal()
  await wait('.ad-slide')
  assert.equal((await createButton.boundingBox()).y,beforeLoad.y)
  assert.equal(await first('#ad-root').getAttribute('data-theme'),'dark')
  assert.equal(await first('.ad-info h2').innerText(),'晴川')
  assert.equal(await first('.ad-secondary').textContent(),'Clear Water')
  assert.equal(await first('.ad-scan').evaluate(n=>getComputedStyle(n).animationName),'ad-beam')
  await click('.ad-theme')
  assert.equal(await first('.ad-scan').evaluate(n=>getComputedStyle(n).animationName),'ad-glint')
  await click('.ad-arrow[aria-label=下一个项目]')
  await wait('.ad-info h2:has-text("试映第二幕")')
  await page.keyboard.press('ArrowLeft')
  await wait('.ad-slide:first-child[aria-pressed=true]')
  await page.emulateMedia({reducedMotion:'reduce'})
  await click('.ad-slide:last-child')
  await wait('.ad-info[data-length=long]')
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.ad-shot:last-child')).opacity === '1')
  await hidden('.ad-scan')
  assert.equal(await first('.ad-pivot').evaluate(n=>getComputedStyle(n).transform),'none')
  for (const width of [320,768,1366]) {
    await page.setViewportSize({width,height:860})
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)
  }
  await click('.ad-minimize')
  await hidden('.ad-spot')
  await click('.ad-display [title=展开预览]')
  await wait('.ad-spot')
  await page.emulateMedia({reducedMotion:'no-preference'})
  console.log('PASS: saved theme, two projection styles, carousel keys, reduced motion and narrow layouts')
  // The labs are served by the optional Deck plugin. Hold an asset in each
  // local fixture to check that its original light surface stays hidden.
  await click('.ad-theme')
  for (const [selector,frame,path] of [
    ['.ad-nav[title=动效图集]','#atlas-frame','gallery'],
    ['#atlas-modes [data-view=text]','#text-frame','motion-library/text-presets']
  ]) {
    let finishLoading
    const drawing = new Promise(resolve => { finishLoading = resolve })
    await page.route('**/api/studio/atlas/' + path + '/index.html', async r => {
      await drawing
      await r.fulfill({contentType:'text/html',body:'<!doctype html><button id="play">Play</button>'})
    }, {times:1})
    await click(selector)
    await first(frame+'[src]').waitFor({state:'attached'})
    assert.equal(await first(frame).evaluate(f=>getComputedStyle(f).visibility),'hidden')
    finishLoading()
    await wait(frame+'[data-themed]')
    assert.equal(await first(frame).evaluate(f=>f.contentDocument.documentElement.dataset.theme),'dark')
  }
  await click('.ad-theme')
  assert.equal(await first('#text-frame').evaluate(f=>f.contentDocument.documentElement.dataset.theme),'light')
  const refreshed = page.waitForResponse(url+'api/studio/list')
  const stateRefresh = page.waitForResponse(url+'api/state')
  await click('.ad-nav[title=我的项目]')
  await (await refreshed).finished()
  await (await stateRefresh).finished()
  await wait('.ad-tile .ad-title:has-text("初稿")')
  console.log('PASS: both embedded labs hide the unstyled frame and track the selected theme')
  await page.route('**/api/studio/list', r => r.fulfill({json:{items:[],styles:[],available:false}}))
  await page.route('**/api/state', async r => {
    const response = await r.fetch()
    const body = await response.json()
    await r.fulfill({response, json:{ ...body, projects:[] }})
  })
  await page.reload()
  await wait('.ad-empty')
  assert.equal(await first('.ad-empty button').innerText(),'新建项目')
  await page.route('**/api/studio/list', r=>r.fulfill({status:503,json:{error:'private list offline'}}), {times:1})
  await page.reload()
  await wait('.ad-warning')
  await click('.ad-warning button')
  await hidden('.ad-warning')
  await wait('.ad-empty')
  let attempts = 0
  await page.route('**/api/state', r => r.fulfill({status:503,json:{error:'retry-' + ++attempts}}), {times:2})
  await page.reload()
  await wait('.ad-warning:has-text("retry-1")')
  await click('.ad-warning button')
  await wait('.ad-warning:has-text("retry-2")')
  await click('.ad-warning button')
  await hidden('.ad-warning')
  await wait('.ad-empty')
  await page.goto(url + '#new')
  await wait('#studio-create')
  await esc()
  await hidden('#studio-create')
  await page.waitForURL(url)
  await page.goto(url + '?classic=1#projects')
  assert.equal(await first('#project-tab').textContent(),'我的项目')
  assert.equal(await first('#font-tab').textContent(),'字体库')
  await wait('#project-panel')
  assert.equal(await page.locator('#ad-root .ad-main').count(),0)
  await page.route('**/workbench/home.js', r => r.abort())
  await page.goto(url + '#projects')
  await wait('#project-panel')
  assert.equal(await page.locator('#ad-root .ad-main').count(),0)
  assert.deepEqual(errors,[])
  console.log('PASS: empty library, both list retries, new project link and classic fallback')
} catch (err) {
  console.error(errors, await first('#studio-error').textContent(), await first('#toast').textContent())
  throw err
} finally {
  await browser.close()
}
