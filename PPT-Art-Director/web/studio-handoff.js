/* Local HTML handoff. Both the classic menu and the React details call this dialog. */
window.studioHandoff = (() => {
  const names = { codex: "Codex", antigravity: "Antigravity", workbuddy: "WorkBuddy", dsh: "DSH", other: "其他宿主" };
  const labels = {
    pending: "待领取", claimed: "已领取", submitted: "已交回", checked: "检查通过", accepted: "已接收",
    stale: "原稿已变化", cancelled: "已结束", failed: "执行未完成", expired: "领取已超时", interrupted: "执行已中断",
  };
  const registration = {
    matched: "已匹配当前程序", partial: "登记不完整", missing: "未发现插件", unverified: "无法核实登记",
    mismatch: "指向其他工作台", modified: "版本或文件有差异", legacy: "检测到同名旧 Skill", unknown: "宿主能力未验证",
  };
  const bar = (...nodes) => {
    const group = el("div", undefined, "actions");
    group.append(...nodes);
    return group;
  };
  const request = async (op, fields = {}) => {
    const operationId = crypto.randomUUID();
    const reply = await api("/api/studio/handoff", { protocol: 1, operationId, op, ...fields });
    if (reply.protocol !== 1 || reply.operationId !== operationId) throw Error("工作台已更新，请重新加载页面。");
    if (!reply.ok) throw Error(reply.error.message);
    return reply.result;
  };

  function steps(task) {
    const line = el("ol", undefined, "handoff-steps");
    line.setAttribute("aria-label", "任务进度");
    const phases = ["pending", "claimed", "submitted", "checked", "accepted"];
    const at = phases.indexOf(task.state);
    const phase = at < 0 ? (task.candidate ? 2 : task.host ? 1 : 0) : at;
    for (const [i, code] of phases.entries()) {
      const point = el("li", labels[code]);
      if (i <= phase) point.className = "reached";
      if (i === phase) point.setAttribute("aria-current", "step");
      line.append(point);
    }
    return line;
  }

  function message(label, text) {
    const field = el("textarea");
    field.readOnly = true;
    field.rows = 5;
    field.setAttribute("aria-label", label);
    field.value = text;
    return field;
  }

  function preview(field) {
    const details = el("details", undefined, "handoff-preview");
    details.append(el("summary", "查看要复制的内容"), field);
    return details;
  }

  async function copyText(field, status) {
    try {
      await navigator.clipboard.writeText(field.value);
      status.textContent = "说明已复制。粘贴到本机对话后，任务仍需由宿主领取或手动交回。";
    } catch {
      field.closest("details").open = true;
      field.focus();
      field.select();
      status.textContent = "浏览器未允许自动复制。已选中说明，按 Ctrl+C 复制。";
    }
  }

  // The panel is shared by the React environment menu and the classic header.
  const hostPanel = $("#host-panel");
  const inspect = $("#hosts-refresh");
  function hostRow(key, info) {
    const row = el("section", undefined, "hosts-row");
    row.dataset.host = key;
    row.dataset.registration = info.registration;
    const heading = el("div", undefined, "hosts-heading");
    heading.append(el("h3", names[key]), el("strong", registration[info.registration] || registration.unknown));
    const installed = result => result == null ? "未验证" : result ? "已安装" : "未找到";
    const facts = el("div", undefined, "hosts-facts");
    facts.append(el("span", "PPT 插件 " + installed(info.pptSkill)), el("span", "HTML 插件 " + installed(info.deckSkill)));
    const actions = info.dispatch ? "可复制说明或启动独立任务" : "可复制领取说明";
    facts.append(el("span", actions));
    row.append(heading, facts);
    if (info.binding) {
      const path = el("p", undefined, "hosts-binding");
      path.append("插件指向 ", el("code", info.binding));
      row.append(path);
    }
    return row;
  }

  let latestCheck = 0;
  async function detect() {
    const check = ++latestCheck;
    const status = $("#hosts-status");
    const body = $("#hosts-body");
    inspect.disabled = true;
    status.textContent = "正在核对本机插件…";
    try {
      const result = await request("capabilities");
      if (check !== latestCheck) return;
      if (!result.workspace) throw Error("请重启新版工作台。");
      $("#hosts-workspace").textContent = result.workspace;
      $("#hosts-version").textContent = "Art Director " + result.version;
      const runtime = result.portable;
      const detail = $("#hosts-runtime");
      detail.hidden = !runtime;
      if (runtime) {
        $("#hosts-version").textContent += " · M5 便携版";
        detail.textContent = [
          "内置 Python " + runtime.python, "Node " + runtime.node,
          runtime.dotnet && runtime.webview ? "桌面窗口可用" : "仅浏览器模式",
          runtime.browser ? "已找到渲染浏览器" : "缺少 Edge / Chrome，无法验收 HTML",
          runtime.powerpoint ? "已检测到 PowerPoint" : "无法原生渲染 PPTX",
          runtime.ffmpeg ? "已检测到 FFmpeg" : "视频抽帧需 FFmpeg"
        ].join(" · ");
      }
      $("#hosts-list").replaceChildren(...["codex","antigravity"].map(key => hostRow(key, result.hosts[key])));
      $("#hosts-cli").textContent = result.hosts.codex.cliFound
        ? "已检测到 Codex CLI。登录、模型权限和看图能力未验证。独立任务需另外确认，可能消耗额度。"
        : "未检测到 Codex CLI。可复制领取说明给对话，或使用手动交接。";
      status.textContent = "";
      body.hidden = false;
    } catch (e) {
      if (check !== latestCheck) return;
      body.hidden = true;
      status.textContent = "暂时无法核对宿主。请确认工作台正在运行后重新检测。" + e.message;
    } finally {
      if (check === latestCheck) inspect.disabled = false;
    }
  }
  inspect.onclick = detect;
  $("#host-status").onclick = () => {
    if (hostPanel.open) return;
    $("#hosts-body").hidden = true;
    hostPanel.showModal();
    detect();
  };

  const quote = value => "'" + value.replaceAll("'", "''") + "'";

  async function open(p, id, act, link) {
    const args = { project: p.id, task: id };
    const current = (brief = false) => request("task.status", { ...args, brief });
    const dialog = $("#editor");
    let capabilities;
    const task = await current();
    if (task.state === "pending" && task.scope) {
      try { capabilities = await request("capabilities"); }
      catch { toast("宿主信息暂不可用，仍可复制文件任务。"); }
    }

    function render(task) {
      const panel = el("div", undefined, "handoff-panel");
      panel.dataset.state = task.state;
      const visible = () => dialog.open && panel.isConnected;
      let busy = false;
      const feedback = el("p", "", "muted handoff-feedback");
      feedback.setAttribute("role", "status");
      const header = el("div", undefined, "handoff-title");
      header.append(el("strong", labels[task.state]), el("span",
        (task.host ? names[task.host] + " · " : "") + "基于第 " + task.revision + " 版", "muted"));
      panel.append(header, steps(task));
      if (task.scope) panel.append(el("p", task.scope, "handoff-scope"));
      const update = async (brief = false) => {
        const next = await current(brief);
        if (visible() && !busy && (!brief || next.state !== task.state || next.technical !== task.technical)) {
          render(next);
          await studio.reload();
        }
      };
      function action(label, run, cls) {
        return button(label, async () => {
          if (busy) return;
          busy = true;
          try { await run(); }
          finally { busy = false; }
        }, cls);
      }
      const done = async text => {
        if (visible()) dialog.close();
        await studio.reload();
        toast(text);
      };
      const manual = async () => {
        if (!confirm("将运行候选稿中的脚本进行检查。请确认来源可信，检查通过后会写回工程并保留历史。")) return;
        feedback.textContent = "正在检查文件副本，完成前请保留此窗口。";
        try {
          const result = await act("apply-edit", { task: id });
          await done("已应用到第 " + result.revision + " 版，请复核实际画面。");
        } finally { feedback.textContent = ""; }
      };
      if (task.state === "pending") {
        const path = message("修改任务说明",
          "请读取这个 Art Director 修改任务，用文件交接方式只改这份副本。完成后告诉我回工作台检查。\n" + task.path);
        const copy = button("复制修改任务", () => copyText(path, feedback), "primary");
        const files = el("div");
        files.append(el("p", "将任务粘贴到能读取本机文件的对话中。Agent 完成后，回到这里检查并应用。"),
          preview(path), bar(copy, action("检查并应用修改", manual)));
        if (capabilities?.workspace) {
          const tools = el("div", undefined, "handoff-tools");
          const modes = el("div", undefined, "handoff-modes");
          modes.setAttribute("role", "group");
          modes.setAttribute("aria-label", "交接方式");
          const switchMode = skill => {
            files.hidden = skill;
            tools.hidden = !skill;
            simple.setAttribute("aria-pressed", String(!skill));
            managed.setAttribute("aria-pressed", String(skill));
            feedback.textContent = "";
          };
          const simple = button("手动交接", () => switchMode(false));
          const managed = button("Skill 领取或派发", () => switchMode(true));
          modes.append(simple, managed);
          switchMode(false);
          const hosts = el("select");
          hosts.setAttribute("aria-label", "执行宿主");
          for (const [value, title] of Object.entries(names)) hosts.add(new Option(title, value));
          const hint = el("p", "", "muted");
          const instruction = message("领取说明", "");
          const dispatch = action("启动独立 Codex 任务", async () => {
            if (!confirm("将把当前任务副本交给本机 Codex CLI，可能消耗模型额度。只启动一次独立任务，交回后仍需你接收。继续吗？")) return;
            const result = await request("task.dispatch", { ...args, host: "codex", base: task.base, confirm: true });
            if (visible()) render(result);
            await studio.reload();
          });
          const select = () => {
            feedback.textContent = "";
            const host = hosts.value;
            const features = capabilities.hosts[host];
            dispatch.hidden = !features.dispatch;
            const mode = features.dispatch ? "可尝试独立任务，登录与模型权限未验证。" : "请复制到本机对话，由宿主主动领取。";
            hint.textContent = registration[features.registration] + "。本次只连接当前工作区。" + mode;
            const python = capabilities.portable ? "& " + quote(capabilities.portable.pythonPath) + " -E -s -B" : "python";
            instruction.value = "请在本机 PowerShell 执行下面的命令，使用指定脚本和工作区。仅在 ok 为 true 时，按 result.path 里的指引修改副本。"
              + "完成后用同一解释器、同一脚本和完整的 result.submitArgs 交回，不要替我接收。遇到错误请停止并告诉我。\n"
              + python + " -X utf8 " + quote(capabilities.cli) + " task-claim " + p.id + " " + id + " --base " + task.base
              + " --host " + host + " --workspace " + quote(capabilities.workspace);
          };
          hosts.onchange = select;
          select();
          const target = el("p", undefined, "hosts-binding");
          target.append("本次工作区 ", el("code", capabilities.workspace));
          tools.append(hosts, hint, target, preview(instruction),
            bar(button("复制领取说明", () => copyText(instruction, feedback)), dispatch));
          panel.append(modes, tools);
        }
        panel.append(files);
      } else if (task.state === "claimed") {
        const expires = new Date(task.expires * 1000).toLocaleString();
        panel.append(el("p", task.background ? "独立任务正在运行，完成后会交回候选稿。" : "等待宿主交回候选稿，其他宿主暂时无法领取。"),
          el("p", "领取有效期至 " + expires + "。此窗口可关闭，进度会保留。", "muted"));
      } else if (["submitted", "checked"].includes(task.state)) {
        const review = { ...args, candidate: task.candidate, confirm: true };
        const checked = task.state === "checked";
        if (task.summary) panel.append(el("p", "修改说明　" + task.summary));
        panel.append(el("p", checked ? "技术检查已通过。请查看校样，确认修改范围和实际画面后接收。"
          : "当前稿保持原样。检查会在本机运行候选稿的脚本，仅检查可信内容。"));
        if (task.checkError) panel.append(el("p", "上次检查未通过。" + task.checkError, "studio-error"));
        if (task.sheet) {
          const proof = link("", "/api/studio/task-proof/" + p.id + "/" + id + "/" + task.candidate);
          proof.className = "handoff-proof";
          const image = el("img");
          image.src = proof.href;
          image.alt = "本次候选稿校样，点击查看大图";
          proof.append(image);
          panel.append(proof);
        }
        const check = action(task.checkError ? "重新检查候选稿" : "检查候选稿", async () => {
          if (!confirm("确认候选来源可信并运行本机检查？检查通过后，仍需单独接收。")) return;
          feedback.textContent = "正在渲染并检查候选稿…";
          try {
            const next = await request("review.check", review);
            if (visible()) render(next);
          } catch (error) {
            const next = await current();
            if (visible()) render(next);
            throw error;
          }
        }, "primary");
        const accept = action("接收修改", async () => {
          if (!confirm("确认将已检查的候选稿接收为新版本？当前版本会保留在历史中。")) return;
          const result = await request("review.accept", review);
          await done("已接收修改，当前为第 " + result.acceptedRevision + " 版。");
        }, "primary");
        panel.append(bar(checked ? accept : check));
      } else {
        const status = {
          stale: "当前稿已经变化。旧任务无法写回，请保留需要的内容，结束任务后从最新稿继续。",
          expired: "领取已超时。请确认原宿主已经停止，保留需要的内容后再结束任务。",
          failed: task.failure, interrupted: "工作台重启时独立任务未交回，未自动重试。请先确认原执行者已停止。",
          accepted: "修改已接收为第 " + task.acceptedRevision + " 版。", cancelled: "任务已结束，副本保留在本机。",
        };
        panel.append(el("p", status[task.state]));
        const retained = task.retained || task.path;
        if (retained) panel.append(el("p", "保留副本　" + retained, "muted"));
      }
      if (!["accepted", "cancelled"].includes(task.state)) {
        const foot = bar(button("刷新状态", () => update()));
        if (task.candidate) foot.append(link("下载候选 ZIP",
          "/api/studio/candidate/" + p.id + "/" + id + "/" + task.candidate, false, true));
        foot.append(action("结束任务", async () => {
          if (!confirm("撤销交回权限并保留副本？此操作不会终止仍在运行的外部程序。")) return;
          await request("task.cancel", { ...args, confirm: true });
          await done("任务已结束，当前稿保持不变。");
        }));
        foot.classList.add("handoff-footer");
        panel.append(feedback, foot);
      }
      modal(p.title + " · 修改任务", [panel]);
      if (["pending", "claimed", "submitted"].includes(task.state)) {
        const poll = async () => {
          if (!visible()) return;
          if (!busy && !document.hidden) {
            try { await update(true); }
            catch { feedback.textContent = "暂时无法读取进度，请检查工作台连接。"; }
          }
          if (visible()) setTimeout(poll, 4000);
        };
        setTimeout(poll, 4000);
      }
    }
    render(task);
  }
  return { open, request };
})();
