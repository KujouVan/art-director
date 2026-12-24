/* Deck Art Director 4.5 • procedural canvas effects. No network, no framework dependencies.
   ink-trace adapts DrawSvgTrace (Vincentwei1021, video-shotcraft, Apache-2.0).
   See dad-components.NOTICE.md and dad-components.LICENSE.txt next to this file. */
(() => {
  "use strict";
  const { sin, cos, abs, exp, floor, pow, PI } = Math,
    tau = 2 * PI,
    W = 1920,
    H = 1080;
  const unit = (f) => Math.min(1, Math.max(0, f)),
    mod = (n, m) => ((n % m) + m) % m;
  function rand(n) {
    let z = Math.imul(n + 98767, 0x9e3779b1);
    z = Math.imul(z ^ (z >>> 16), 0x85ebca6b);
    z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35);
    return ((z ^ (z >>> 16)) >>> 0) / 4294967296;
  }
  function smooth(a, b, v) {
    const x = unit((v - a) / (b - a));
    return x * x * (3 - 2 * x);
  }
  const edo = "秽土鼬",
    summer = "夏日鼬",
    bookends = "夏日鼬 · 首尾版";
  // All origins are in stage coordinates. Seconds include a representative poster time for editing.
  const catalog = {
    "crow-flight": {
      name: "惊鸦散羽",
      source: edo,
      about: "从一个落点振翅冲出，前景羽片翻转，金尘留在身后。",
      tags: "鸦群 飞鸟 羽毛 剪影 爆发 转折",
      seconds: 4.2,
      poster: 1.03,
      defaults: { x: 564, y: 775, color: "#100f18", accent: "#e09a59", count: 19, angle: -29 },
    },
    "black-flame": {
      name: "玄焰浮烬",
      source: edo,
      about: "焰芯逆光上卷，边缘泛红，两侧余烬错速升起。",
      tags: "火焰 黑焰 燃烧 余烬 火星 粒子",
      seconds: 5,
      poster: 2.3,
      loop: true,
      defaults: { x: 960, y: 1080, color: "#100912", accent: "#ff532f", count: 66, width: 1540 },
    },
    "title-portal": {
      name: "穿字入景",
      source: bookends,
      about: "纸面扇花展开，镜头穿过字的笔画，露出下层画面。",
      tags: "标题 开场 镂空 遮罩 穿字 片头",
      seconds: 3.6,
      poster: 1.56,
      defaults: {
        x: 960,
        y: 540,
        color: "#f7e7c1",
        accent: "#b24c29",
        text: "潮汐",
        font: "STKaiti, KaiTi, serif",
      },
    },
    sparkler: {
      name: "掌心花火",
      source: summer,
      about: "把发光点对准棒尖，火星沿弧线飞离，末端碎成小光点。",
      tags: "仙女棒 火星 棒尖 焰火 光源 节庆",
      seconds: 3.2,
      poster: 1.6,
      loop: true,
      defaults: { x: 1060, y: 475, color: "#fff1aa", accent: "#ff8226", count: 108, wind: -17 },
    },
    "river-fireworks": {
      name: "江上花火",
      source: summer,
      about: "升空、双层绽放、星尾下坠。水下的光带跟随天空亮度。",
      tags: "烟花 夜空 水面 倒影 涟漪 节庆",
      seconds: 4,
      poster: 1.54,
      loop: true,
      defaults: { x: 980, y: 359, color: "#ffe397", accent: "#ff7258", count: 133, radius: 320, horizon: 789 },
    },
    "tide-ring": {
      name: "金环收潮",
      source: bookends,
      about: "上下两道潮线合拢，金色笔尖围着原画勾出一个圆窗。",
      tags: "结尾 谢幕 金环 闭幕 收束 圆窗 片尾 海浪",
      seconds: 5,
      poster: 4.4,
      defaults: { x: 654, y: 526, color: "#0c2139", accent: "#ffd487", radius: 352, count: 360 },
    },
    "ink-trace": {
      name: "墨线圈注",
      source: "离岛电台",
      about: "裁切角标定位，笔尖沿圆角框闭合，末笔划出强调线。",
      tags: "描边 圈注 强调 数字 数据 阅读 注释",
      seconds: 4.4,
      poster: 3.58,
      defaults: { x: 960, y: 540, color: "#122a47", accent: "#d84e2b", width: 1210, height: 543, radius: 33 },
    },
  };
  const ranges = {
    x: [0, W],
    y: [0, H],
    scale: [0.1, 4],
    speed: [0.1, 5],
    opacity: [0, 1],
    seed: [0, 999999],
    delay: [0, 120],
    step: [0, 999],
    count: [1, 640],
    radius: [1, 960],
    angle: [-180, 180],
    wind: [-200, 200],
    horizon: [0, 1080],
    width: [20, W],
    height: [20, H],
  };
  function options(raw) {
    if (typeof raw === "string") raw = { id: raw };
    const id = raw?.id;
    if (typeof id !== "string" || !Object.hasOwn(catalog, id)) throw Error("动效组件不存在 " + id);
    const opts = { id, scale: 1, speed: 1, opacity: 1, seed: 37, delay: 0, step: 0, ...catalog[id].defaults };
    for (const [name, v] of Object.entries(raw)) {
      if (!Object.hasOwn(opts, name)) throw Error(id + " 未知参数 " + name);
      if (name === "color" || name === "accent") {
        if (typeof v !== "string" || !/^#[0-9a-f]{6}$/i.test(v)) throw Error(name + " 需要 #RRGGBB");
      } else if (name === "text" || name === "font") {
        if (typeof v !== "string" || !v.trim() || v.length > (name === "text" ? 12 : 128))
          throw Error(id + " 参数无效 " + name);
      } else if (name !== "id") {
        const [lo, hi] = ranges[name];
        if (
          !Number.isFinite(v) ||
          v < lo ||
          v > hi ||
          (["step", "count", "seed"].includes(name) && !Number.isInteger(v))
        )
          throw Error(id + " " + name + " 超出范围 " + lo + " ~ " + hi);
      }
      opts[name] = v;
    }
    return opts;
  }
  function markup(input) {
    const rows = (Array.isArray(input) ? input : [input]).map(options);
    if (!rows.length) throw Error("动效列表为空");
    const data = JSON.stringify(rows)
      .replaceAll("&", "&amp;")
      .replaceAll("'", "&#39;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;");
    return (
      '<canvas width="1920" height="1080" aria-hidden="true" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none" data-dad-scene=\'' +
      data +
      "'></canvas>"
    );
  }
  // Each effect owns its drawing state. No reads from the previous frame, including during scrubbing.
  function build(c, p) {
    const { id, x, y, scale, accent, color, count, seed, opacity } = p;
    function alpha(a) {
      c.globalAlpha = unit(a) * opacity;
    }
    function oval(x, y, w, h, color, a = 1, r = 0, stroke = 0) {
      if (w <= 0 || h <= 0 || a < 0.006) return;
      alpha(a);
      c.beginPath();
      c.ellipse(x, y, w, h, r, 0, tau);
      if (stroke) {
        c.lineWidth = stroke;
        c.strokeStyle = color;
        c.stroke();
      } else {
        c.fillStyle = color;
        c.fill();
      }
    }
    function line(x, y, X, Y, col, a = 1, w = 1) {
      if (a < 0.005) return;
      alpha(a);
      c.strokeStyle = col;
      c.lineWidth = w;
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(X, Y);
      c.stroke();
    }
    function glow(x, y, r, col, a, ratio = 1) {
      if (a < 0.005 || r <= 0) return;
      c.save();
      c.translate(x, y);
      c.scale(1, ratio);
      const g = c.createRadialGradient(0, 0, 0, 0, 0, r);
      g.addColorStop(0, col);
      g.addColorStop(0.32, col + "88");
      g.addColorStop(1, col + "00");
      alpha(a);
      c.fillStyle = g;
      c.fillRect(-r, -r, r * 2, r * 2);
      c.restore();
    }
    function glint(x, y, r, a, col, rot = 0) {
      if (a <= 0) return;
      c.save();
      c.translate(x, y);
      c.rotate(rot);
      glow(0, 0, r * 1.8, col, a * 0.52);
      c.fillStyle = "#fff8dc";
      alpha(a);
      for (let i = 0; i < 4; i++) {
        c.beginPath();
        c.moveTo(0, 0);
        c.lineTo(-r * 0.12, 0);
        c.quadraticCurveTo(-r * 0.03, -r * 0.1, 0, -r);
        c.quadraticCurveTo(r * 0.03, -r * 0.1, r * 0.12, 0);
        c.fill();
        c.rotate(PI / 2);
      }
      c.restore();
    }
    function local() {
      c.translate(x, y);
      c.scale(scale, scale);
    }
    // Feather barbs and articulated wings from the summer edition, driven by the Edo burst cone.

    function feather(x, y, size, yaw, roll, color, edge, alpha) {
      c.save();
      c.translate(x, y);
      c.rotate(yaw);
      c.scale(size / 112, ((0.2 + 0.8 * abs(cos(roll))) * size) / 112);
      const bend = 14 * sin(roll * 0.77),
        spine = (q) => bend * q * (1 - q) * 3 - 4 * q;
      for (let side of [-1, 1]) {
        c.beginPath();
        c.moveTo(-42, spine(0.08));
        const d = side === 1 ? 1.08 : 0.77;
        for (let i = 0; i <= 72; i++) {
          const v = i / 72,
            w = sin(PI * v ** 0.86) ** 0.71 * 15 * d;
          let offset =
            (i === 37 || i === 23 || i === 9 || i === 16 ? 0.52 : 1) * (0.93 + 0.11 * rand(i + 66 * side));
          c.lineTo(-43 + 97 * v + w * 0.3 * offset, spine(v) + side * w * offset);
        }
        for (let i = 24; i >= 0; i--) c.lineTo(-43 + (97 * i) / 24, spine(i / 24) - 0.4 * side);
        c.closePath();
        c.fillStyle = color;
        c.globalAlpha = opacity * alpha;
        c.fill();
        for (let i = 0; i < 26; i++) {
          const v = 0.04 + i * 0.033,
            r = sin(PI * v) ** 0.85,
            xx = -43 + 97 * v;
          line(
            xx,
            spine(v),
            xx + 12 * r,
            spine(v + 0.08) + side * d * 13 * r,
            edge,
            alpha * (0.08 + 0.17 * rand(i + 43)),
            0.56,
          );
        }
      }
      c.beginPath();
      c.moveTo(-58, 2);
      c.quadraticCurveTo(-7, bend * 1.52, 54, -4);
      c.strokeStyle = edge;
      c.globalAlpha = opacity * alpha * 0.85;
      c.lineWidth = 1.03;
      c.stroke();
      c.restore();
    }
    function crow(x, y, size, phase, roll, bank, color, a) {
      c.save();
      c.translate(x, y);
      c.rotate(roll);
      c.scale(size / 64, size / 64);
      c.fillStyle = color;
      c.globalAlpha = opacity * a;
      for (let side of [-1, 1]) {
        let shoulder = sin(phase) - 0.31,
          wrist = sin(phase - 0.73) * 1.26 - 0.42;
        let m = side * cos(bank),
          tilt = sin(bank) * side;
        let ex = 6 + m * 12,
          ey = shoulder * 13 + tilt * 14,
          wx = ex - 9 + 10 * m,
          wy = ey + 12 * wrist + tilt * 11;
        c.beginPath();
        c.moveTo(6, 1);
        c.quadraticCurveTo(9 + m * 5, ey * 0.7, ex, ey);
        c.lineTo(wx + 2, wy);
        c.lineTo(wx - 11, wy - 0.9 * wrist);
        c.quadraticCurveTo(ex - 14, ey + 4, -8, 2);
        c.closePath();
        c.fill();
        for (let j = 0; j < 7; j++) {
          const X = wx - 11 + 1.92 * j,
            Y = wy - wrist * (2 - j * 0.12);
          const px = X - (11 - 1.54 * j) - 5 * (1 - cos(phase)) * 0.5,
            py = Y + wrist * (4 + 1.22 * j) + tilt * 6;
          c.beginPath();
          c.moveTo(X - 1.4, Y - wrist * 3);
          c.lineTo(px, py);
          c.quadraticCurveTo(px + 4, py + 0.5, X + 3, Y - wrist * 2);
          c.closePath();
          c.fill();
        }
      }
      oval(-1, 0, 12, 4.35, color, a, -0.14);
      oval(10, -2.6, 4.9, 3.84, color, a);
      c.beginPath();
      c.moveTo(12, -4.6);
      c.lineTo(20, -2);
      c.lineTo(12, -1.9);
      c.fill();
      c.beginPath();
      c.moveTo(-6, -1);
      c.lineTo(-23, -2.3);
      c.lineTo(-25, 6);
      c.lineTo(-6, 2.4);
      c.fill();
      c.restore();
    }
    function sparkler(t) {
      const wind = p.wind;
      c.save();
      local();
      c.scale(2.65, 2.65);
      c.globalCompositeOperation = "lighter";
      const f = 0.83 + 0.1 * sin(37 * t) + 0.07 * sin(73 * t);
      glow(0, 0, 94, accent, f * 0.43);
      glow(0, 0, 27, accent, f * 0.94);
      for (let i = 0; i < count; i++) {
        const clock = t * 1.78 + rand(i * 43 + seed),
          p = clock % 1,
          s = seed + i + floor(clock) * 137;
        const a = rand(s * 19 + 6) * tau,
          k = 0.32 + rand(s * 23) * 0.85,
          L = k * 108 * (1 - exp(-p * 1.75));
        const xx = cos(a) * L + wind * p * p,
          yy = sin(a) * L + 60 * p * p;
        const d = 0.075 + rand(s + 983) * 0.2,
          b = (1 - p * p) * f * (0.5 + 0.5 * rand(i * 773 + 11));
        line(
          xx,
          yy,
          xx - d * (cos(a) * k * 94 * exp(-p * 1.75) + wind * 2 * p),
          yy - d * (sin(a) * k * 94 * exp(-p * 1.75) + 71 * p),
          p < 0.29 ? color : accent,
          b,
          0.6 + rand(i * 7 + 14),
        );
        if (i % 3 === 0) oval(xx, yy, 1.8, 0.97, color, b, a);
        if (i % 11 === 0 && p < 0.72) glint(xx, yy, 3.6, b * 0.95, accent, a);
      }
      glint(0, 0, 20 + 5 * sin(t * 28), f, color, t * 0.55);
      oval(0, 0, 4, 4, "#ffffe9", f);
      c.restore();
    }
    function shell(t, x, y, r, seed, period, colors, n = 88) {
      const age = mod(t + 0.77, period) - 0.77;
      if (t < -0.77) return;
      if (age > 2.58) return;
      c.save();
      c.globalCompositeOperation = "lighter";
      if (age < 0) {
        let q = -age / 0.77;
        for (let j = 0; j < 42; j++) {
          const v = q + j * 0.0065;
          oval(
            x - r * 0.12 * v * v + (rand(j) - 0.5) * j * 0.13,
            y + v * (0.42 + v * 1.1) * r,
            1,
            0.65 + rand(j * 3),
            colors[0],
            0.85 * (1 - j / 42),
          );
        }
        glint(x - 0.12 * r * q * q, y + q * (0.42 + q * 1.1) * r, 6, 0.94, colors[0]);
        c.restore();
        return;
      }
      const a = exp(-age * 6);
      glow(x, y, r * 1.26, colors[1], 0.55 * a + 0.11 * unit(1 - age / 2));
      glow(x, y, r * 0.29, colors[0], a);
      for (let i = 0; i < n; i++) {
        const k = seed + i * 59,
          b = ((i + 0.2 * rand(k + 17)) * tau) / n;
        const speed = r * (i % 4 === 0 ? 0.41 + 0.25 * rand(k + 2) : 0.88 + 0.24 * rand(k + 2)),
          vx = cos(b) * speed,
          vy = sin(b) * speed;
        const life = 1.1 + 1.45 * rand(k + 3),
          alpha = unit((life - age) * 1.58);
        if (alpha <= 0) continue;
        const col = colors[i % colors.length];
        let px, py;
        for (let j = 0; j < 9; j++) {
          const dt = age - j * (0.025 + 0.014 * rand(k + 7)),
            d = 1 - exp(-dt * 2.1);
          if (dt < 0) break;
          const X = x + vx * d + dt * dt * 3,
            Y = y + vy * d + dt * dt * r * 0.224;
          if (j > 0) line(X, Y, px, py, col, alpha * (1 - j / 9) * 0.91, 1.36 + 0.59 * rand(k + 4));
          else {
            glow(X, Y, 8, col, 0.39 * alpha);
            oval(X, Y, 1.62, 1.17, "#fffac3", alpha, b);
            if (i % 6 === 0) glint(X, Y, 4.6, alpha * 0.84, col, b);
          }
          px = X;
          py = Y;
        }
        for (let j = 0; j < 6; j++) {
          const v = rand(k + 11 + j) * 1.24,
            h = age - v;
          if (h < 0 || h > 0.8) continue;
          const d = 1 - exp(-v * 2.1);
          oval(
            x + vx * d + (rand(191 + k + j) - 0.5) * h * 18,
            y + vy * d + (v * v * 0.224 + h * h * 0.34) * r,
            1.07,
            0.76,
            col,
            unit(1 - h / 0.8) * alpha * (0.57 + 0.43 * sin(k + 20 * h)),
            b,
          );
        }
      }
      c.restore();
    }
    function water(t, x, y, w, h, tint, light, seed = 0) {
      for (let i = 0; i < 122; i++) {
        const z = rand(i * 11 + seed),
          j = seed + i * 23;
        const amp = pow(0.5 + 0.5 * sin(2 * t + z * 29 + i * 6 + 0.85 * cos(2 * t + i)), 3);
        const xx = x + (rand(j + 29) + rand(j + 99) - 1) * w + sin(t * 1.3 + i * 8) * 9;
        const yy = y + z * h + 1.7 * cos(i + 1.35 * t),
          s = (0.15 + z) * (0.7 + rand(j + 239));
        line(
          xx,
          yy,
          xx + s * (i % 5 === 0 ? 25 : 9),
          yy - 0.32,
          tint,
          light * amp * (0.34 + 0.62 * rand(j + 7)),
          0.46 + s * 0.86,
        );
      }
    }
    function ring(t, x, y, r, col, period, alpha) {
      for (let i = 0; i < 3; i++) {
        const q = mod(t / period - i * 0.14, 1),
          d = (1 - (1 - q) ** 2) * r,
          b = sin(q * PI) * (1 - q) * alpha;
        oval(x, y, d, d * 0.081, col, b, 0, 1.26 - i * 0.25);
        oval(x + d * 0.53, y + d * 0.064, d * 0.12, 0.8, "#ffe6bb", b);
      }
    }
    function fan(d, x, y, rad, p, shade, seed = 120) {
      const sweep = Math.min(1, p) * tau;
      d.save();
      d.translate(x, y);
      d.rotate(-PI * 0.5);
      for (let i = 0; i < 88; i++) {
        const a = (tau * i) / 88,
          amt = unit((sweep - a + 0.08) * 2.8);
        if (amt <= 0) continue;
        const length = rad * (0.52 + rand(i + seed) * 0.46) * amt,
          k = 0.08 + 0.22 * rand(i * 12 + seed);
        d.lineWidth = i % 4 === 0 ? 2.6 : 1.1;
        d.globalAlpha = opacity * amt * (i % 2 ? 0.56 : 0.94);
        d.beginPath();
        d.moveTo(cos(a) * rad * k, sin(a) * rad * k);
        d.lineTo(cos(a) * length, sin(a) * length);
        d.strokeStyle = shade;
        d.stroke();
        d.beginPath();
        d.arc(cos(a) * (length + 10), sin(a) * (length + 10), i % 4 ? 1.5 : 3.5, 0, tau);
        d.fillStyle = shade;
        d.fill();
      }
      d.restore();
    }
    function flight(t) {
      local();
      const theta = (p.angle * PI) / 180,
        strength = smooth(0, 0.19, t) * (1 - smooth(2.9, 4.14, t));
      for (let i = 0; i < count * 2; i++) {
        const k = seed + i * 41,
          u = unit((t - rand(k) * 0.37) / 3.7),
          a = theta + rand(k + 1) * 2.6 - 1.3;
        const d = (1 - exp(-u * 5)) * (96 + rand(k + 8) * 742);
        oval(
          cos(a) * d + u * 60,
          sin(a) * d + u * u * 332,
          2 + 3 * rand(k + 3),
          1.6,
          accent,
          strength * (0.55 + 0.41 * cos(i + 8 * t)),
          a,
        );
      }
      for (let i = 0; i < count; i++) {
        const k = seed + i * 109,
          age = t - rand(k) * 0.69;
        if (age < 0) continue;
        const u = age / 3.64,
          a = theta + (rand(k + 1) - 0.5) * 1.04;
        const d = age * (480 + rand(k + 3) * 530) * (1 - 0.072 * age);
        const X = d * cos(a) + (rand(k + 8) - 0.5) * 170 + 37 * sin(3 * age + i);
        const Y = d * sin(a) + (rand(k + 4) - 0.5) * 128 + 26 * cos(i + age * 4) - age * 27;
        const size = (59 + 86 * rand(k + 17)) * (0.49 + 0.64 * smooth(0, 1.2, age));
        const bank = 0.68 * cos(i * 9 + age * 3.8),
          flap = rand(k + 6) * tau + age * (8 + rand(k + 7) * 5);
        c.save();
        c.translate(X, Y);
        c.rotate(a);
        if (cos(a) < 0) c.scale(1, -1);
        crow(
          0,
          0,
          size,
          flap,
          0.19 * sin(age * 6 + i),
          bank,
          color,
          smooth(0, 0.17, age) * (1 - smooth(0.55, 1, u)),
        );
        c.restore();
      }
      for (let i = 0; i < Math.ceil(count * 0.48); i++) {
        const k = i * 79 + seed,
          u = unit((t - rand(k) * 0.51) / 3.62);
        const ax = theta + (rand(k + 13) - 0.5) * 2.62,
          d = (1 - exp(-u * 4)) * (139 + 690 * rand(k + 4));
        feather(
          cos(ax) * d - 160 * u + 28 * sin(10 * u + i),
          sin(ax) * d + u * u * 630 + 34 * cos(8 * u + k),
          62 + 125 * rand(k + 21),
          ax + u * 3 + 0.87 * sin(u * 7 + k),
          u * 7 + i,
          color,
          accent,
          smooth(0, 0.12, u) * (1 - smooth(0.7, 1, u)),
        );
      }
    }
    // Integrate vertical travel and lateral oscillation analytically, instead of replaying n update() calls.
    function fire(t) {
      local();
      const w = p.width;
      glow(0, -65, w * 0.68, accent, 0.64 + 0.066 * sin(t * 6), 0.48);
      // The base stays attached to the page edge as the original loose embers separate.
      for (let layer = 0; layer < 2; layer++) {
        const ink = layer ? color : accent,
          steps = Math.min(57, Math.ceil(count * 0.65));
        c.save();
        alpha(layer ? 0.97 : 0.52);
        c.fillStyle = ink;
        const ramp = c.createLinearGradient(0, -440, 0, 14);
        ramp.addColorStop(0, ink + "33");
        ramp.addColorStop(0.67, ink);
        ramp.addColorStop(1, ink);
        c.fillStyle = ramp;
        c.strokeStyle = accent + "75";
        c.lineWidth = 1.4;
        for (let j = 0; j < steps; j++) {
          const k = seed + j * 13 + layer * 499,
            q = j / steps,
            a = t * (3.6 + rand(k)) + 0.37 * j,
            xx = (q - 0.5) * w;
          const len =
            (141 + 221 * rand(k + 5)) *
            (0.82 + 0.21 * cos(a * 1.5)) *
            (0.34 + 0.66 * sin(PI * q)) *
            (layer ? 0.92 : 1.19);
          const dx = sin(a) * len * 0.19,
            b = (w / steps) * 0.92;
          c.beginPath();
          c.moveTo(xx - b, 14);
          c.bezierCurveTo(xx + b * 0.42 + dx, -len * 0.35, xx - 2 * b + dx, -len * 0.58, xx - dx, -len);
          c.bezierCurveTo(xx - b * 0.41 + dx, -len * 0.56, xx + b * 1.8, -len * 0.44, xx + b, 14);
          c.fill();
          if (layer && j % 3 === 0) c.stroke();
        }
        c.restore();
      }
      for (let i = 0; i < count; i++) {
        const k = seed + i * 71,
          phase = t * (0.34 + rand(k) * 0.57) + rand(k + 1),
          u = phase % 1;
        const j = k + floor(phase) * 397,
          h = 125 + rand(j + 1) * 466;
        const xx = (rand(j + 5) - 0.5) * w + 29 * sin(t * 3 + i) + u * 63,
          yy = 68 - u * h;
        const a = smooth(0, 0.23, u) * (1 - smooth(0.33, 1, u));
        const bend = 40 * sin(5 * u + i * 2.4) + 18 * cos(t * 7 + i),
          b = (8 + rand(j + 6) * 34) * (1 - 0.68 * u);
        const len = h * (0.26 + 0.22 * rand(j + 1)) * (1 - 0.4 * u);
        c.save();
        c.translate(xx, yy);
        alpha(0.97 * a);
        c.shadowColor = accent;
        c.shadowBlur = 13;
        c.fillStyle = color;
        c.strokeStyle = accent;
        c.lineWidth = 1.5;
        c.beginPath();
        c.moveTo(bend, -len);
        c.bezierCurveTo(-bend * 0.6 + b, -len * 0.54, b * 1.7, -len * 0.22, 0, len * 0.32);
        c.bezierCurveTo(-b * 1.25, -len * 0.06, -b * 0.85 - bend * 0.2, -len * 0.55, bend, -len);
        c.fill();
        alpha(a * 0.85);
        c.stroke();
        c.restore();
      }
      for (let i = 0; i < count * 2; i++) {
        const k = seed + i * 83,
          u = mod(rand(k) + t * (0.16 + 0.43 * rand(k + 1)), 1);
        const X = (rand(k + 4) - 0.5) * w + u * 128 + 22 * sin(u * 7 + i),
          Y = -u * (463 + 540 * rand(k + 5));
        const a = (1 - u * u) * (0.62 + 0.35 * cos(10 * t + i)),
          r = 1 + 3.2 * rand(k + 2);
        glow(X, Y, r * 4, accent, a * 0.57);
        oval(X, Y, r * 0.7, 1.7 * r, i % 4 ? accent : "#ffedb6", a, 0.37);
      }
    }
    function river(t) {
      const r = p.radius * scale,
        h = p.horizon,
        age = mod(t, 4) - 0.77;
      c.save();
      c.beginPath();
      c.rect(0, 0, W, h);
      c.clip();
      c.translate(x, y);
      c.scale(scale * 1.6, scale * 1.6);
      shell(age, 0, 0, p.radius / 1.6, seed, 4, [color, accent, color], count);
      c.restore();
      if (h === H) return;
      c.save();
      c.beginPath();
      c.rect(0, h, W, H - h);
      c.clip();
      const flash = age < 0 ? 0.13 : exp(-age * 1.21);
      const width = r * (0.27 + 0.88 * (1 - exp(-Math.max(0, age) * 2.1)));
      c.globalCompositeOperation = "lighter";
      glow(x, h, width * 1.5, accent, 0.39 * flash, 0.38);
      water(t, x, h, width, H - h, color, 0.25 + 1.2 * flash, seed);
      water(t + 0.5, x, h, width * 0.65, H - h, accent, 0.18 + 0.81 * flash, seed + 317);
      water(t * 0.7, x, h, width * 0.37, H - h, color, 0.33 + flash, seed + 661);
      ring(t, x, h + 18, r * 0.67, color, 1.8, 0.41);
      c.restore();
    }
    // A wave matte and four staggered strokes adapted from the closing plate.
    function tide(t) {
      const drop = smooth(0, 2.1, t),
        circle = smooth(0.98, 2.31, t),
        r = p.radius * scale + 172 * (1 - circle);
      for (let side = 0; side < 2; side++) {
        const path = new Path2D(),
          start = side ? H + 60 : -60;
        path.moveTo(-8, start);
        for (let j = -8; j <= W + 8; j += 8) {
          const swell = sin(j * 0.0035 + t * 1.13) * 13 + sin(j * 0.009 - t * 2) * 6;
          const pos = start + (y - start) * drop + (side ? -1 : 1) * 79 * circle;
          path.lineTo(j, pos + swell * (1 - circle) + (side ? -1 : 1) * sin(drop * PI) * (j - 960) * 0.063);
        }
        path.lineTo(W + 8, start);
        path.closePath();
        c.save();
        const windowPath = new Path2D();
        windowPath.rect(-1, -1, W + 2, H + 2);
        windowPath.moveTo(x + r, y);
        windowPath.arc(x, y, r, 0, tau);
        c.clip(windowPath, "evenodd");
        alpha(1);
        c.fillStyle = color;
        c.fill(path);
        c.strokeStyle = accent;
        c.lineWidth = 4.5;
        alpha(0.75 * (1 - smooth(1.8, 2.13, t)));
        c.stroke(path);
        c.restore();
      }
      if (circle > 0.02) {
        // Shallow brass contour engravings stay outside the opening.
        c.save();
        c.beginPath();
        c.rect(-2, -2, W + 4, H + 4);
        c.moveTo(x + r, y);
        c.arc(x, y, r, 0, tau);
        c.clip("evenodd");
        alpha(0.27 * circle);
        c.strokeStyle = accent;
        c.lineWidth = 1.12;
        for (let i = 0; i < 16; i++) {
          const j = i * 16;
          c.beginPath();
          c.moveTo(-10, 718 + j);
          c.bezierCurveTo(510, 1147 + j, 963, 688 + j, 1332, 870 + j);
          c.bezierCurveTo(1657, 1039 + j, 1848, 781 + j * 0.8, 1966, 648 + j * 0.8);
          c.stroke();
        }
        c.restore();
      }
      const u = smooth(1.34, 3.5, t),
        a0 = 1.85,
        a = a0 + tau * u;
      if (!u) return;
      const col = c.createLinearGradient(x - r, y - r, x + r, y + r);
      for (const [at, ink] of [
        [0, accent],
        [0.33, "#fffce4"],
        [0.61, accent],
        [0.82, accent + "99"],
        [1, accent],
      ])
        col.addColorStop(at, ink);
      for (let j = 0; j < 4; j++) {
        const v = unit(u - 0.026 * j + 0.03 * j * smooth(0.72, 1, u));
        if (v <= 0) continue;
        c.strokeStyle = col;
        alpha([0.94, 0.59, 0.42, 0.82][j]);
        c.lineWidth = [3, 1.4, 1, 1.8][j];
        c.beginPath();
        c.arc(x, y, r + 1 + j * 3.35, a0, a0 + tau * v);
        c.stroke();
      }
      for (let j = 0; j < count; j++) {
        const th = rand(j + seed) * tau + a0;
        if (th > a) continue;
        const d = r + 14 + rand(j * 5 + 346) ** 4 * 58;
        oval(
          x + d * cos(th),
          y + d * sin(th),
          rand(j * 98) * 2.6 + 0.38,
          0.86,
          accent,
          (0.46 + 0.43 * sin(j * 11 + 3 * t)) * (1 - (j % 3) * 0.13),
          th + PI / 2,
        );
      }
      const light = 1 - smooth(3.53, 4.31, t);
      if (light > 0) {
        c.save();
        c.globalCompositeOperation = "lighter";
        const X = x + (r + 1) * cos(a),
          Y = y + (r + 1) * sin(a);
        glow(X, Y, 96, accent, 0.69 * light);
        glint(X, Y, 27 * light, light, accent, t);
        for (let j = 0; j < 74; j++) {
          const s = mod(t * 2.5 + rand(seed + j), 1),
            q = a - s * (0.44 + rand(j + 39) * 0.2),
            rr = r + 1 + (rand(j * 91) - 0.4) * 104 * s;
          oval(
            x + rr * cos(q),
            y + rr * sin(q) + 29 * s * s,
            1.2 + rand(j) * 4,
            1.2,
            accent,
            (1 - s) * light,
            q + PI / 2,
          );
        }
        c.restore();
      }
    }
    // Search an 8-way neighbourhood in the actual raster. The first frame after font loading is remeasured.
    let glyph;
    function letterMask() {
      const mask = document.createElement("canvas");
      mask.width = W;
      mask.height = H;
      const d = mask.getContext("2d", { willReadFrequently: true });
      d.font = "bold 600px " + p.font;
      const box = d.measureText(p.text),
        w = box.actualBoundingBoxLeft + box.actualBoundingBoxRight,
        h = box.actualBoundingBoxAscent + box.actualBoundingBoxDescent;
      const sc = Math.min(1290 / Math.max(w, 1), 516 / Math.max(h, 1)) * scale;
      d.translate(x, y);
      d.rotate(-0.055);
      d.scale(sc, sc);
      d.fillText(p.text, box.actualBoundingBoxLeft - w * 0.5, box.actualBoundingBoxAscent - h * 0.5);
      const pixels = d.getImageData(0, 0, W, H).data;
      let best = -Infinity,
        px = x,
        py = y;
      for (let row = 0; row < H; row += 6)
        for (let col = 0; col < W; col += 6) {
          const at = 4 * (row * W + col) + 3;
          if (pixels[at] < 246) continue;
          let r = 3;
          search: for (; r < 135; r += 3) {
            if (col < r || row < r || col >= W - r || row >= H - r) break;
            for (const offset of [r, r * W, r * W + r, r * W - r])
              if (pixels[at + 4 * offset] < 246 || pixels[at - 4 * offset] < 246) break search;
          }
          const score = r - Math.hypot(col - x - w * sc * 0.18, row - y) * 0.025;
          if (score > best) {
            best = score;
            px = col;
            py = row;
          }
        }
      const paper = document.createElement("canvas");
      paper.width = W;
      paper.height = H;
      return { mask, px, py, paper, ready: document.fonts.status };
    }
    function portal(t) {
      if (t >= 3.54) return;
      if (!glyph || glyph.ready !== document.fonts.status) glyph = letterMask();
      const { px, py, paper, mask } = glyph,
        d = paper.getContext("2d");
      d.save();
      d.fillStyle = color;
      d.fillRect(0, 0, W, H);
      d.strokeStyle = accent;
      d.globalAlpha = 0.16;
      for (let j = 0; j < 18; j++) {
        d.beginPath();
        d.moveTo(-10, 861 + 16 * j);
        d.bezierCurveTo(560, 571 + 22 * j, 1100, 1311 + 5 * j, 1940, 648 + 21 * j);
        d.stroke();
      }
      d.globalAlpha = 1;
      fan(d, 1530, 253, 177, 0.18 + 0.88 * smooth(0, 1.45, t), accent, seed);
      fan(d, 298, 716, 208, 0.15 + 0.93 * smooth(0.1, 1.78, t), accent, seed + 21);
      d.globalAlpha = 1;
      d.globalCompositeOperation = "destination-out";
      d.drawImage(mask, 0, 0);
      d.restore();
      const travel = unit((t - 2.24) / 1.3),
        z =
          1.06 -
          0.06 * smooth(0, 1.12, t) +
          0.023 * smooth(1.12, 2.3, t) +
          Math.expm1(4.26 * pow(travel, 2.56));
      const track = (v, dim) =>
        Math.max(-(dim - v) * (z - 1), Math.min(v * (z - 1), (dim * 0.5 - v) * smooth(2.15, 3.55, t)));
      c.translate(track(px, W) - px * (z - 1), track(py, H) - py * (z - 1));
      c.scale(z, z);
      alpha(1 - smooth(3.19, 3.54, t));
      c.drawImage(paper, 0, 0);
    }

    // Ported from island-radio/assets/trace.js. Local easing replaces the CustomEase dependency.
    function makeTrace() {
      const ctx = c,
        w = p.width,
        h = p.height,
        x = -w / 2,
        y = -h / 2,
        r = Math.min(p.radius, w / 2, h / 2);
      const ux = x + w * 0.09,
        uy = y + h * 0.76,
        uw = w * 0.43,
        ink = color;
      const rrPoint = (u, x, y, w, h, r) => {
        const sx = w - 2 * r,
          sy = h - 2 * r,
          arc = (Math.PI * r) / 2;
        const Ltot = 2 * sx + 2 * sy + 4 * arc;
        let s = (((u % 1) + 1) % 1) * Ltot;
        const segs = [
          [sx, (k) => [x + r + k * sx, y]],
          [arc, (k) => [x + w - r + r * Math.sin((k * Math.PI) / 2), y + r - r * Math.cos((k * Math.PI) / 2)]],
          [sy, (k) => [x + w, y + r + k * sy]],
          [
            arc,
            (k) => [x + w - r + r * Math.cos((k * Math.PI) / 2), y + h - r + r * Math.sin((k * Math.PI) / 2)],
          ],
          [sx, (k) => [x + w - r - k * sx, y + h]],
          [arc, (k) => [x + r - r * Math.sin((k * Math.PI) / 2), y + h - r + r * Math.cos((k * Math.PI) / 2)]],
          [sy, (k) => [x, y + h - r - k * sy]],
          [arc, (k) => [x + r - r * Math.cos((k * Math.PI) / 2), y + r - r * Math.sin((k * Math.PI) / 2)]],
        ];
        for (const [len, f] of segs) {
          if (s <= len) return f(len > 0 ? s / len : 0);
          s -= len;
        }
        return [x + r, y];
      };

      const UL_PATH = "M4,14 C70,6 150,18 230,9 S290,10 300,8";
      const clamp = (x) => Math.min(1, Math.max(0, x));
      const out = (t) => 1 - (1 - t) ** 4,
        snap = (t) => 1 - (1 - t) ** 5;
      const cubicInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - 4 * (1 - t) ** 3);
      const cubicOut = (t) => 1 - (1 - t) ** 3;
      const clampRamp = (f, start, duration, fn = clamp) => fn(clamp((f - start) / duration));
      const lineLength = 2 * (w + h - 4 * r) + 2 * Math.PI * r;
      const underline = new Path2D(UL_PATH);
      const measure = document.createElementNS("http://www.w3.org/2000/svg", "path");
      measure.setAttribute("d", UL_PATH);
      const length = measure.getTotalLength();
      return (time) => {
        const frame = time * 30;
        const ramp = (s, d, fn) => clampRamp(frame, s, d, fn);
        const p = ramp(10, 40, cubicInOut);
        const flash = frame < 52 ? ramp(50, 2) : 1 - ramp(52, 6, out);
        const traceOp = 1 - ramp(56, 10);
        const pop = ramp(50, 10, out);
        local();
        ctx.save();
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.strokeStyle = accent;
        ctx.lineWidth = 3;
        ctx.globalAlpha = opacity * (1 - ramp(52, 12, out));
        for (let i = 0; i < 4; i++) {
          const dx = i === 0 || i === 3 ? 1 : -1,
            dy = i < 2 ? 1 : -1;
          const px = x + (dx === 1 ? 0 : w) - dx * (17 + pop * 18),
            py = y + (dy === 1 ? 0 : h) - dy * (17 + pop * 18);
          const n = 46 * ramp(i * 2, 12, snap);
          ctx.beginPath();
          ctx.moveTo(px + dx * n, py);
          ctx.lineTo(px, py);
          ctx.lineTo(px, py + dy * n);
          ctx.stroke();
        }
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, r);
        ctx.globalAlpha = opacity * (1 - traceOp);
        ctx.strokeStyle = ink;
        ctx.lineWidth = 3;
        ctx.stroke();
        if (p > 0 && traceOp > 0) {
          ctx.globalAlpha = opacity * traceOp;
          ctx.strokeStyle = flash > 0.5 ? accent : ink;
          ctx.lineWidth = 6 + flash * 5;
          ctx.setLineDash([p * lineLength, 2 * lineLength]);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.globalAlpha *= Math.min(clamp(p / 0.02), clamp((0.995 - p) / 0.025));
          for (let k = 0; k < 4; k++) {
            const [nx, ny] = rrPoint(p - k * 0.003, x, y, w, h, r);
            ctx.beginPath();
            ctx.arc(nx, ny, 10 - k * 2, 0, 2 * Math.PI);
            ctx.fillStyle = accent;
            ctx.fill();
          }
        }
        ctx.restore();
        const up = ramp(74, 18, cubicOut);
        if (!up) return;
        ctx.save();
        ctx.globalAlpha = opacity;
        ctx.translate(ux, uy);
        ctx.scale(uw / 300, 1);
        ctx.lineCap = "round";
        ctx.lineWidth = 12;
        ctx.strokeStyle = accent;
        ctx.setLineDash([length * up, 2 * length]);
        ctx.stroke(underline);
        const tip = measure.getPointAtLength(up * length);
        ctx.globalAlpha = opacity * Math.min(clamp(up / 0.04), clamp((0.99 - up) / 0.07));
        ctx.fillStyle = accent;
        ctx.beginPath();
        ctx.arc(tip.x, tip.y, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      };
    }
    const painter = {
      "black-flame": fire,
      "crow-flight": flight,
      "title-portal": portal,
      sparkler: sparkler,
      "river-fireworks": river,
      "tide-ring": tide,
      "ink-trace": makeTrace,
    }[id];
    return id === "ink-trace" ? painter() : painter;
  }

  function create(canvas, config) {
    const ctx = canvas.getContext("2d");
    if (!ctx) throw Error("无法绘制 2D 动效");
    const rows = Array.isArray(config) ? config : [config];
    if (!rows.length) throw Error("动效列表为空");
    const layers = rows.map((raw) => {
      const p = options(raw);
      return { p, draw: build(ctx, p), info: catalog[p.id] };
    });
    function duration(step = 0) {
      return Math.max(
        0,
        ...layers.map(({ p, info }) => (step === p.step ? p.delay + info.seconds / p.speed : 0)),
      );
    }
    function render(seconds, step = 0, poster = false) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      for (const { p, draw, info } of layers) {
        if (p.step > step) continue;
        let t = (seconds - p.delay) * p.speed;
        if (poster) t = poster === "deck" && p.id === "title-portal" ? info.seconds : info.poster;
        else if (p.step < step) t = info.loop ? info.poster : info.seconds;
        else if (t < 0) continue;
        ctx.save();
        try {
          ctx.scale(canvas.width / W, canvas.height / H);
          ctx.lineCap = "round";
          ctx.lineJoin = "round";
          draw(info.loop ? t : Math.min(t, info.seconds));
        } finally {
          ctx.restore();
        }
      }
    }
    return {
      duration,
      render,
      continuous: (step) => layers.some(({ p, info }) => p.step === step && info.loop),
      poster: (step = Infinity, mode = true) => render(0, step, mode),
    };
  }

  // Use only one clock per deck. The editor owns the clock while scrubbing, never a competing ticker.
  function mount(stage) {
    if (!stage) return;
    // A synced canvas maps 0–100% to its own opening clip. Never run its RAF too.
    const cache = new WeakMap();
    const synced=new Set();
    function scan(slide) {
      const free = [];
      for (const canvas of slide.querySelectorAll("canvas[data-dad-scene]")) {
        const source = canvas.dataset.dadScene;
        const driver = canvas.hasAttribute("data-dad-sync") && canvas.closest("[data-dad-progress]");
        let slot = cache.get(canvas);
        if (!slot || slot.source !== source || slot.driver !== driver) {
          slot?.controller.abort();
          try {
            slot = { source, driver, scene:create(canvas, JSON.parse(source)), controller:new AbortController() };
          } catch (e) {
            console.warn("[Deck] 无法挂载场景",e.message,canvas);
            continue;
          }
          cache.set(canvas,slot);
          if (driver) {
            const scene=slot.scene, set=fraction=>scene.render(unit(fraction)*scene.duration(0),0);
            synced.add(canvas);
            driver.addEventListener("dad:progress",({detail})=>set(detail.value/100),{signal:slot.controller.signal});
            set(Number(driver.style.getPropertyValue("--dad-progress") || 0));
          }
        }
        if (!driver) free.push(slot.scene);
      }
      return free;
    }
    let pages = Array.from(stage.children, scan);
    stage.addEventListener("dad:scenes", () => {
      stop();
      for(const canvas of synced){
        if(!stage.contains(canvas)||!canvas.hasAttribute("data-dad-scene")){
          cache.get(canvas)?.controller.abort();
          cache.delete(canvas);
          synced.delete(canvas);
        }else if(!canvas.hasAttribute("data-dad-sync"))synced.delete(canvas);
      }
      pages = Array.from(stage.children,scan);
      resume();
    });
    const media = matchMedia("(prefers-reduced-motion: reduce)");
    const verify = new URLSearchParams(location.search).get("verify") === "all";
    const preview = () => stage.hasAttribute("data-dad-preview");
    const blocked = () =>
      verify || preview() || document.hidden || media.matches || stage.hasAttribute("data-presenter-editing");
    let clock = 0,
      step = 0,
      raf = 0,
      last = 0,
      active = -1;
    // A slide can disappear or be inserted while a preview is open. It may have no mounted scene.
    const durationAt = (i, s) => Math.max(0, ...(pages[i] || []).map((sc) => sc.duration(s)));
    const poster = (i, through = Infinity) => pages[i]?.forEach((scene) => scene.poster(through, "deck"));
    function stop() {
      cancelAnimationFrame(raf);
      raf = 0;
      last = 0;
    }
    function tick(now) {
      if (blocked() || active !== stage.index) {
        stop();
        return;
      }
      if (last) clock += (now - last) / 1000;
      last = now;
      for (const scene of pages[active]) scene.render(clock, step);
      if (pages[active].some((scene) => scene.duration(step) > clock || scene.continuous(step)))
        raf = requestAnimationFrame(tick);
      else stop();
    }
    function resume() {
      stop();
      if (preview()) return;
      if (media.matches || verify || stage.hasAttribute("data-presenter-editing")) {
        // Reduced motion must still respect a presenter's unrevealed steps.
        poster(stage.index, verify || stage.hasAttribute("data-presenter-editing") ? Infinity : step);
        return;
      }
      if (!document.hidden && pages[stage.index]?.length) tick(performance.now());
    }
    function play(i, s, instant = false) {
      if (i !== stage.index || preview()) return;
      step = s;
      active = i;
      clock = instant ? durationAt(i, step) : 0;
      resume();
    }
    stage.addEventListener("dad:duration", ({ detail: d }) => {
      for (const sc of pages[d.slideIndex] || []) d.duration = Math.max(d.duration, sc.duration(d.step));
    });
    stage.addEventListener("dad:frame", ({ detail: d }) => {
      stop();
      for (const sc of pages[d.slideIndex] || [])
        media.matches ? sc.poster(d.step, "deck") : sc.render(d.time, d.step);
    });
    stage.addEventListener("dad:frameend", ({ detail: d }) => {
      active = d.slideIndex;
      step = d.step;
      clock = durationAt(active, step);
      queueMicrotask(resume);
    });
    stage.addEventListener("dad:step", ({ detail: d }) => play(d.slideIndex, d.step, d.instant));
    stage.addEventListener("dad:replay", () => play(stage.index, 0));
    media.addEventListener("change", resume);
    document.addEventListener("visibilitychange", resume);
    new MutationObserver(resume).observe(stage, {
      attributes: true,
      attributeFilter: ["data-presenter-editing", "data-dad-preview"],
    });
    pages.forEach((_, i) => poster(i));
    play(stage.index, 0);
    document.fonts.ready.then(() => {
      if (!preview()) {
        pages.forEach((_, i) => {
          if (i !== active) poster(i);
        });
        resume();
      }
    });
  }
  const api = { catalog, ranges, create, options, markup };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof window !== "undefined") {
    window.DadComponents = api;
    const start = () => mount(document.querySelector("deck-stage"));
    if (document.readyState === "loading") window.addEventListener("DOMContentLoaded", start, { once: true });
    else start();
  }
})();
