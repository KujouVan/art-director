/* Native PowerPoint slide planning. HTML motion belongs to the deck editor. */
const motionLabels = {
  native: "PowerPoint 原生动画（默认）",
  static: "静态设计",
};
const typeLabels = {
  static: "静态素材",
  none: "不添加动画",
  native_animation: "原生动画",
};
const motionStatus = {
  planned: "待制作",
  planning: "正在设计",
  running: "正在制作",
  exporting: "正在导出",
  completed: "已完成",
  failed: "需要处理",
  cancelled: "已取消",
};
const motionDescriptions = {
  static: "保持所有页面静态，专注内容与平面设计。",
  native: "用 PowerPoint 原生动画安排文字、形状和图片的出场顺序。",
};
statuses.motion_plan_ready = "动态方案已准备好";
function motionSelect(values, value) {
  const s = el("select");
  for (const [k, v] of Object.entries(values)) {
    const o = el("option", v);
    o.value = k;
    s.append(o);
  }
  s.value = value;
  return s;
}
async function motionProject(p) {
  const data = await api("/api/motion/project/" + p.id);
  const pl = data.plan;
  const strategy = motionSelect(motionLabels, pl.strategy);
  strategy.setAttribute("aria-label", "动态设计策略");
  const desc = el("p", motionDescriptions[strategy.value]);
  const rows = pl.pages.map((row) => ({ ...row }));
  const list = el("div");
  async function save(accepted) {
    return api("/api/motion/plan", {
      project: p.id,
      strategy: strategy.value,
      pages: rows,
      accepted,
    });
  }
  async function design(auto = true, page = null, instruction = "") {
    if (strategy.value === "native" && !backgroundReady()) return;
    await save(false);
    const r = await api("/api/motion/design", {
      project: p.id,
      auto_execute: auto,
      page_index: page,
      instruction,
    });
    toast(r.message || "开始动态设计");
  }
  function draw() {
    list.replaceChildren();
    for (const row of rows) {
      const line = el("div", undefined, "motion-row");
      const s = motionSelect(typeLabels, row.motion_type);
      s.querySelector('[value="native_animation"]').disabled = strategy.value === "static";
      s.setAttribute("aria-label", `第 ${row.page_index + 1} 页动态方式`);
      s.onchange = () => {
        row.motion_type = s.value;
        row.user_override = true;
      };
      line.append(
        el("b", `第 ${row.page_index + 1} 页`),
        s,
        el("small", row.purpose || "等待 Art Director 规划"),
        button("调整这一页", async () => {
          await save(false);
          adjustMotionPage(p, row.page_index);
        }),
        button("重新制作这一页", () =>
          design(
            true,
            row.page_index,
            "重新制作本页动态效果，保持内容和整体风格。",
          ),
        ),
      );
      list.append(line);
    }
  }
  strategy.onchange = () => {
    desc.textContent = motionDescriptions[strategy.value];
    if (strategy.value === "static")
      for (const r of rows) {
        r.motion_type = "static";
        r.user_override = false;
      }
    draw();
  };
  draw();
  const records = el("div");
  let signature = "";
  async function update() {
    if (!$("#editor").open) return;
    const current = await api("/api/motion/project/" + p.id);
    const next = JSON.stringify([
      current.export,
      current.pipeline,
      current.plan,
      current.planning,
    ]);
    if (next === signature) return;
    signature = next;
    records.replaceChildren(el("h3", "制作进度"));
    if (current.planning?.status === "running")
      records.append(el("p", "Art Director 正在规划逐页动画…"));
    if (current.planning?.error)
      records.append(el("p", current.planning.error, "error"));
    for (const [label, x] of [
      ["整套动态制作", current.pipeline],
      ["演示文稿", current.export],
    ])
      if (x) {
        records.append(
          el("p", label + "：" + (motionStatus[x.status] || x.status)),
        );
        if (x.message) records.append(el("p", x.message));
        if (x.error) records.append(el("p", x.error, "error"));
      }
    if (current.export?.file) {
      const a = el("a", "下载动态演示文稿");
      a.href = fileURL(`projects/${p.id}/${current.export.file}`);
      records.append(a);
    }
    if (current.plan.updated_at !== pl.updated_at)
      records.append(button("查看最新逐页方案", () => motionProject(p)));
  }
  modal("动态设计 · " + p.name, [
    strategy,
    desc,
    button("保存策略", async () => {
      await save(false);
      toast("已保存本项目的设计策略");
    }),
    button("让 Art Director 完成动态设计", () => design(true), "primary"),
    button("先看方案", () => design(false)),
    el("h3", "逐页方案"),
    el(
      "p",
      pl.needs_review
        ? "旧版方案有页面需要重新选择动画方式。请先核对标记的页面，保存后再制作。原成品会保留。"
        : "可以先看方案，再调整单页。你指定的逐页方式会优先保留。",
    ),
    list,
    button("按当前方案制作", async () => {
      await save(true);
      await api("/api/motion/execute", { project: p.id });
      toast("开始导出当前方案");
      await update();
    }),
    records,
  ]);
  await update();
  const timer = setInterval(() => {
    if (
      !$("#editor").open ||
      $("#editor-title").textContent !== "动态设计 · " + p.name
    ) {
      clearInterval(timer);
      return;
    }
    update().catch((e) => toast(e.message));
  }, 5000);
}
function adjustMotionPage(p, index) {
  const text = el("textarea");
  text.placeholder = "例如：人物柔和显现，线条更慢一些；或者只让背景粒子运动。";
  modal(`调整第 ${index + 1} 页动态`, [
    el(
      "p",
      "描述这一页的动画节奏和出场顺序，其他页面保留原方案。",
    ),
    text,
    button(
      "按这个要求修改",
      async () => {
        if (!backgroundReady()) return;
        if (!text.value.trim()) throw Error("请描述希望调整的效果");
        const r = await api("/api/motion/design", {
          project: p.id,
          page_index: index,
          instruction: text.value,
          auto_execute: true,
        });
        toast(r.message);
        await motionProject(p);
      },
      "primary",
    ),
    button("返回逐页方案", () => motionProject(p)),
  ]);
}
function appendMotionControls(card, p) {
  if (p.pages)
    card
      .querySelector(".actions")
      .append(button("动态设计", () => motionProject(p)));
  const x = p.motion_export;
  if (x) {
    card.append(el("p", `动态演示文稿：${motionStatus[x.status] || x.status}`));
    if (x.error) card.append(el("p", x.error, "error"));
    if (x.file) {
      const a = el("a", "下载动态演示文稿");
      a.href = fileURL(`projects/${p.id}/${x.file}`);
      card.append(a);
    }
  }
}
