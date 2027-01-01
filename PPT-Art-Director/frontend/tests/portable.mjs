// Exercise the user-facing field, without touching the system clipboard or any real Agent.
import { chromium } from "playwright-core"
import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import { execFileSync } from "node:child_process"

const [url, root, host, id] = process.argv.slice(2)
const data = path.join(root, "Data")
assert.match(root, /[\\/]QA[\\/]/)
assert.match(id, /^w-\w+$/)
assert.ok(["codex", "antigravity"].includes(host))
assert.equal((await (await fetch(url + "api/version")).json()).root, data)
const browser = await chromium.launch({channel:"msedge", headless:true})
try {
  const page = await browser.newPage({viewport:{width:1440,height:920}})
  await page.route("**/*", route => route.request().url().startsWith(url) ? route.continue() : route.abort())
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {value: {writeText: async text => { window.copied = text }}})
  })
  page.setDefaultTimeout(15000)
  await page.goto(url)
  await page.locator('.ad-tile[data-key="' + id + '"] .ad-title').click()
  await page.locator(".selected-project").getByRole("button", {name:"交给 Agent 修改"}).click()
  const m = page.locator("#editor-body")
  const click = name => m.getByRole("button", {name, exact:true}).click()
  await m.getByLabel("修改范围").fill("验证便携副本交接，调整标题。")
  await click("建立任务副本")
  await click("Skill 领取或派发")
  await m.getByLabel("执行宿主").selectOption(host)
  await click("复制领取说明")
  const cmd = (await page.evaluate(() => window.copied)).trim().split("\n").at(-1)
  const task = JSON.parse(fs.readFileSync(path.join(data, "studio-projects", id, "record.json"))).edit_task
  const quote = text => "'" + text.replaceAll("'", "''") + "'"
  const py = path.join(root, "Runtime/Python/python.exe")
  const cli = path.join(root, "App/PPT-Art-Director/skills/ppt-art-director/scripts/pad_cli.py")
  assert.match(task.id, /^[a-z0-9-]+$/i)
  assert.match(task.base, /^[a-z0-9:_-]+$/i)
  assert.equal(cmd, "& " + quote(py) + " -E -s -B -X utf8 " + quote(cli)
      + " task-claim " + id + " " + task.id + " --base " + task.base + " --host " + host
      + " --workspace " + quote(data))
  const raw = execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command",
    "$OutputEncoding=[Console]::OutputEncoding=[System.Text.UTF8Encoding]::new($false); " + cmd],
    {encoding:"utf8", windowsHide:true, timeout:30000})
  const reply = JSON.parse(raw)
  assert.equal(reply.ok, true)
  console.log(JSON.stringify(reply.result))
} finally {
  await browser.close()
}
