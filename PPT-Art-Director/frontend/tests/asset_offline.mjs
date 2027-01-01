import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import path from 'node:path'
import fs from 'node:fs'

const [port, home] = process.argv.slice(2)
const url = 'http://127.0.0.1:' + port + '/'
const single = path.join(home, 'offline.html')
const browser = await chromium.launch({channel:process.env.AD_BROWSER || 'msedge', headless:true})
const errors = []
try {
  const author = await browser.newPage()
  author.setDefaultTimeout(16000)
  author.on('pageerror', err => errors.push(err.message))
  await author.route('**/*', r => r.request().url().startsWith(url) || r.request().url().startsWith('blob:') ?
    r.continue() : r.abort())
  await author.goto(url)
  await author.waitForFunction(() => window.editor && !!window.ClickPresenter?.motion)
  await author.evaluate(() => window.ClickPresenter.motion.seek(1,0,0))
  const [download] = await Promise.all([author.waitForEvent('download'),author.locator('#dmPublish').click()])
  await download.saveAs(single)
  await author.close()
  const html = fs.readFileSync(single, 'utf8')
  assert(html.includes('data:image/webp;base64,'))
  assert(!/data-studio-base|X-Studio-Session|html-deck-editor\.js|id="editorShell"|motion-studio\.js/.test(html))
  for (const [file,editable] of [[path.join(home,'reopen','index.html'),true],[single,false]]) {
    const offline = await browser.newContext({offline:true})
    const page = await offline.newPage()
    page.setDefaultTimeout(12000)
    page.on('pageerror', err => errors.push(err.message))
    page.on('request', r => {if (/^https?:/i.test(r.url())) errors.push('Network request in offline deck')})
    await page.goto(pathToFileURL(file).href)
    await page.waitForFunction(() => window.ClickPresenter && document.querySelector('#chosen')?.naturalWidth > 0)
    assert.equal(await page.locator('deck-stage > section').count(), 2)
    assert.equal(await page.evaluate(() => !!window.editor), editable)
    assert.equal(await page.evaluate(() => document.querySelector('deck-stage').index), 0)
    await page.keyboard.press('ArrowRight')
    await page.waitForFunction(() => document.querySelector('deck-stage').index === 1)
    assert.equal(await page.locator('section[data-deck-active] h1').textContent(),'第二页')
    await offline.close()
    console.log('PASS offline file playback, pages 1 → 2, selected image loaded, editable =',editable)
  }
  assert.deepEqual(errors,[])
} finally {
  await browser.close()
}
