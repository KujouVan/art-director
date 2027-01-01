import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { chromium } from 'playwright-core'
import axe from 'axe-core'

const [, , port, id, python, other, oldPort] = process.argv
const data = process.env.PAD_DATA
assert(/^[0-9]+$/.test(port) && /^w-[a-f0-9]{16}$/.test(id))
assert(/[\\/]test-artifacts[\\/]handoff-test-/.test(data))
const origin = 'http://127.0.0.1:' + port
const project = path.join(data, 'studio-projects', id)
const record = () => JSON.parse(fs.readFileSync(path.join(project, 'record.json'), 'utf8'))
const caller = { ...process.env, PAD_DATA:other, PAD_PORT:oldPort }
const localCli = path.resolve('../skills/ppt-art-director/scripts/pad_cli.py')
const run = (...args) => JSON.parse(execFileSync(python, ['-B', '-X', 'utf8', localCli, ...args],
  {encoding:'utf8', env:caller})).result
assert.equal((await (await fetch(origin+'/api/version')).json()).root, data)
const browser = await chromium.launch({channel: process.env.AD_BROWSER || 'msedge', headless:true})
const context = await browser.newContext({ viewport:{width:1366,height:860}, acceptDownloads:true })
await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin })
await context.route('**/*', r => r.request().url().startsWith(origin+'/') ? r.continue() : r.abort())
const page = await context.newPage()
const errors = []
page.on('pageerror', error => errors.push(error.message))
page.on('dialog', dialog => {
  if (dialog.message().includes('消耗模型额度')) {
    errors.push('unexpected dispatch')
    return dialog.dismiss()
  }
  return dialog.accept()
})
const details = page.locator('.selected-project')
const modal = page.locator('#editor-body')
const action = name => modal.getByRole('button',{name,exact:true})
const state = async name => modal.locator('.handoff-panel[data-state="'+name+'"]').waitFor({ timeout:180000 })
const snap = async (name, selector='.handoff-panel') => {
  assert(await page.locator(selector).evaluate(x => x.scrollWidth <= x.clientWidth + 1))
  const problems = await page.evaluate(async selector => {
    const result = await window.axe.run(document.querySelector(selector), {
      runOnly:['wcag2a','wcag2aa','wcag21a','wcag21aa'],
    })
    return result.violations.map(v=>[v.id,v.nodes[0].target,v.nodes[0].failureSummary])
  }, selector)
  if (problems.length) errors.push({name, problems})
  if (process.env.AD_HANDOFF_SHOTS) await page.screenshot({path:path.join(process.env.AD_HANDOFF_SHOTS,name+'.png')})
}
async function inspectAndAccept(revision) {
  await state('submitted')
  assert.equal(record().revision || 1, revision - 1)
  assert.equal(await action('接收修改').count(),0)
  await action('检查候选稿').click()
  await state('checked')
  await modal.locator('.handoff-proof img').evaluate(img=>img.decode())
  assert.equal(record().revision || 1, revision - 1)
  assert(!record().edit_task.token)
  await snap('review-'+revision)
  await action('接收修改').click()
  await page.locator('#editor').waitFor({state:'hidden'})
  assert.equal(record().revision, revision)
  assert.equal(record().review_pending,true)
}
async function inspectHosts(mode) {
  const panel = page.locator('#host-panel')
  if (mode === 'classic') await page.locator('#host-status').click()
  else {
    await page.locator('.ad-local').click()
    await page.getByRole('menuitem',{name:'宿主与交接'}).click()
  }
  await panel.locator('#hosts-body').waitFor()
  assert.equal(await panel.locator('#hosts-workspace').innerText(), data)
  assert.equal(await panel.locator('[data-registration=matched]').count(),2)
  assert((await panel.locator('#hosts-cli').innerText()).includes('未验证') ||
    (await panel.locator('#hosts-cli').innerText()).includes('未检测到'))
  const updated = page.waitForResponse(r => r.url().endsWith('/api/studio/handoff') &&
    r.request().postDataJSON()?.op === 'capabilities')
  await panel.locator('#hosts-refresh').click()
  await updated
  await panel.locator('#hosts-refresh:enabled').waitFor()
  await snap('hosts-'+mode, '#host-panel')
  if (mode === 'dark') {
    await page.setViewportSize({width:390,height:844})
    await snap('hosts-narrow', '#host-panel')
    await page.setViewportSize({width:1366,height:860})
  }
  await page.keyboard.press('Escape')
  await panel.waitFor({state:'hidden'})
}
try {
  await page.goto(origin)
  await page.evaluate(axe.source)
  await inspectHosts('light')
  await page.locator('.ad-tile[data-key="'+id+'"] .ad-title').click()
  await details.getByRole('button',{ name:'查看修改任务' }).click()
  await state('submitted')
  await snap('submitted')
  const [zip] = await Promise.all([page.waitForEvent('download'),modal.getByRole('link',{name:'下载候选 ZIP'}).click()])
  assert.equal(zip.suggestedFilename(),'candidate.zip')
  assert.equal(await zip.failure(),null)
  await inspectAndAccept(2)
  console.log('PASS browser inspected frozen result and real contact sheet before accepting r2')
  await page.locator('.ad-theme').click()
  await page.locator('#ad-root[data-theme="dark"]').waitFor({state:'attached'})
  await inspectHosts('dark')
  await details.getByRole('button',{name:'交给 Agent 修改'}).click()
  await modal.getByLabel('修改范围').fill('调整首页标题，保留刚刚改过的第二页。')
  await action('建立任务副本').click()
  await state('pending')
  await snap('manual')
  await action('复制修改任务').click()
  const text = await page.evaluate(()=>navigator.clipboard.readText())
  assert(text.includes('task.md') && !text.includes('task-claim'))
  assert(!record().edit_task.lease)
  await action('Skill 领取或派发').click()
  const host = modal.getByLabel('执行宿主')
  await host.selectOption('workbuddy')
  assert(!await action('启动独立 Codex 任务').isVisible())
  await action('复制领取说明').click()
  const instruction = await page.evaluate(()=>navigator.clipboard.readText())
  assert(instruction.includes('--host workbuddy') && !instruction.includes('secret'))
  assert(!record().edit_task.lease)
  await snap('workbuddy')
  await page.setViewportSize({width:390,height:844})
  await snap('narrow')
  await page.setViewportSize({width:1366,height:860})
  await host.selectOption('codex')
  await snap('codex')
  const task = record().edit_task
  const args = ['task-claim', id, task.id, '--base', task.base, '--host', 'codex']
  await action('复制领取说明').click()
  const copied = await page.evaluate(()=>navigator.clipboard.readText())
  const cmd = copied.trim().split('\n').at(-1)
  const quoted = value => "'" + value.replaceAll("'", "''") + "'"
  // Only run the exact expected command, with paths from this isolated fixture.
  assert.equal(cmd, 'python -X utf8 '+quoted(localCli)+' '+args.join(' ')+' --workspace '+quoted(data))
  const claim = process.platform==='win32'
    ? JSON.parse(execFileSync('powershell.exe', ['-NoProfile','-NonInteractive','-Command',
        '$OutputEncoding=[Console]::OutputEncoding=[System.Text.UTF8Encoding]::new($false);'+cmd],
        {encoding:'utf8', env:caller, windowsHide:true})).result
    : run(...args,'--workspace',data)
  assert.deepEqual(claim.submitArgs.slice(-2), ['--workspace',data])
  assert(claim.path.startsWith(data+path.sep))
  await action('刷新状态').click()
  await state('claimed')
  assert.equal(await action('检查并应用修改').count(),0)
  const file = path.join(path.dirname(claim.path),'deck','index.html')
  const original = fs.readFileSync(file,'utf8')
  assert(original.includes('交接后内容'))
  fs.writeFileSync(file,original.replace('保留首页','首页已确认'))
  run(...claim.submitArgs,'--summary','已调整首页标题，保留第二页。')
  await state('submitted')
  await inspectAndAccept(3)
  await page.goto(origin+'/?classic=1')
  await page.evaluate(axe.source)
  await inspectHosts('classic')
  assert.deepEqual(errors,[])
  console.log('PASS environment panel, copied command with conflicting defaults, review and return to r3')
} catch (error) {
  console.error(errors, await page.locator('#toast').textContent(), await modal.innerText().catch(()=>null))
  throw error
} finally {
  await browser.close()
}
