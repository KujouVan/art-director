// Original demo plates, intentionally independent from the transparent components.
function paintPlate(canvas, id) {
  const d = canvas.getContext("2d"),
    { sin, cos, PI } = Math;
  let seed = 177;
  const r = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const w = 1920,
    h = 1080;
  d.save();
  d.scale(canvas.width / w, canvas.height / h);
  const grad = (stops, y = 0, end = h) => {
    const g = d.createLinearGradient(0, y, 0, end);
    stops.forEach((s, i) => g.addColorStop(i / (stops.length - 1), s));
    return g;
  };
  function box(x, y, W, H, col) {
    d.fillStyle = col;
    d.fillRect(x, y, W, H);
  }
  function disc(x, y, r, col) {
    d.fillStyle = col;
    d.beginPath();
    d.arc(x, y, r, 0, 2 * PI);
    d.fill();
  }
  function haze(x, y, r, col) {
    const g = d.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, col);
    g.addColorStop(1, col.slice(0, 7) + "00");
    box(x - r, y - r, r * 2, r * 2, g);
  }
  function hill(z, amp, n, col, base = h) {
    d.beginPath();
    d.moveTo(-2, base);
    for (let i = -2; i <= w + 8; i += 4) {
      const a = i / 150 + n * 5.1;
      d.lineTo(
        i,
        z +
          amp *
            (0.58 * sin(0.52 * a) +
              0.34 * cos(a * 1.4) +
              0.12 * sin(2.5 * a) +
              0.04 * sin(5.7 * a) +
              0.04 * r()),
      );
    }
    d.lineTo(w + 8, base);
    d.closePath();
    d.fillStyle = col;
    d.fill();
  }
  function reed(x, y, len, dir, ink) {
    d.save();
    d.translate(x, y);
    d.scale(dir, 1);
    d.strokeStyle = ink;
    d.fillStyle = ink;
    d.lineWidth = 1 + len / 180;
    d.beginPath();
    d.moveTo(0, 0);
    d.quadraticCurveTo(0.07 * len, -0.56 * len, 0.43 * len, -len);
    d.stroke();
    for (let k = 0; k < 10; k++) {
      const a = 0.26 + k * 0.052,
        b = (0.14 * a + 0.29 * a * a) * len,
        j = (1.12 * a - 0.12 * a * a) * len;
      const s = k % 2 ? 1 : -1,
        l = (0.11 + r() * 0.19) * len;
      d.beginPath();
      d.moveTo(b, -j);
      d.quadraticCurveTo(b + l * 0.55 * s, -j - l * 0.6, b + s * l, -j - 0.38 * l);
      d.quadraticCurveTo(b + s * 0.45 * l, -j - 0.45 * l, b, -j);
      d.fill();
    }
    d.translate(0.43 * len, -len);
    d.rotate(0.85);
    d.beginPath();
    d.ellipse(0, 0, len * 0.015, len * 0.134, 0, 0, 2 * PI);
    d.fill();
    d.restore();
  }
  function sail(x, y, s, ink, cloth) {
    d.save();
    d.translate(x, y);
    d.scale(s, s);
    d.fillStyle = ink;
    box(0, -170, 3, 166, ink);
    d.beginPath();
    d.moveTo(-84, -21);
    d.quadraticCurveTo(0, -9, 93, -27);
    d.lineTo(62, -2);
    d.lineTo(-51, -2);
    d.closePath();
    d.fill();
    d.fillStyle = cloth;
    d.beginPath();
    d.moveTo(-6, -169);
    d.quadraticCurveTo(-58, -99, -62, -32);
    d.lineTo(-6, -38);
    d.fill();
    d.beginPath();
    d.moveTo(6, -155);
    d.quadraticCurveTo(68, -83, 73, -44);
    d.lineTo(6, -35);
    d.fill();
    d.fillStyle = ink;
    d.globalAlpha = 0.6;
    for (let i = 0; i < 21; i++) box(-65 + r() * 54, i * 4, r() * 93 + 30, 1.7, ink);
    d.restore();
  }
  function clouds(col) {
    for (let i = 0; i < 38; i++) {
      d.save();
      d.translate(-50 + r() * 2020, r() * 716);
      d.scale(1, 0.02 + r() * 0.08);
      haze(0, 0, 160 + r() * 450, col);
      d.restore();
    }
  }
  function waves(y, top, bottom, glint, origin) {
    box(0, y, w, h - y, grad([top, bottom], y, h));
    for (let i = 0; i < 1234; i++) {
      const z = r(),
        x = r() * w,
        k = y + (h - y) * z;
      d.globalAlpha = (0.1 + 0.32 * r()) * (1 - 0.38 * z);
      box(x, k, (0.31 + z) * (r() * 126 + 8), 1.4 + z * 1.6, i % 3 ? bottom : glint);
    }
    for (let i = 0; i < 345; i++) {
      const z = r();
      d.globalAlpha = (0.05 + 0.62 * r()) * (1 - z * z);
      box(
        origin + (r() + r() - 1) * (70 + z * 377),
        y + z * (h - y),
        r() * (30 + z * 93),
        1.2 + z * 3.2,
        glint,
      );
    }
    d.globalAlpha = 1;
  }
  if (id === "crow-flight" || id === "black-flame") {
    const dark = id === "black-flame";
    box(
      0,
      0,
      w,
      h,
      grad(dark ? ["#080911", "#271734", "#a32929", "#ffac53"] : ["#bc634c", "#f7c48f", "#f5d9ac"]),
    );
    if (dark) {
      haze(981, 858, 677, "#ff6233");
      clouds("#ff75612f");
      disc(972, 475, 258, "#fa6740");
      haze(967, 492, 446, "#ff362f70");
      disc(949, 450, 236, "#1a111f");
      for (let i = 0; i < 6; i++)
        hill(
          755 + 68 * i,
          170 - i * 15,
          i + 70,
          ["#852325", "#6d1d28", "#411523", "#2a1120", "#1b1017", "#100c17"][i],
        );
    } else {
      disc(1110, 455, 342, grad(["#951e22", "#e23818", "#fc7447"], 145, 785));
      clouds("#fff3cbab");
      for (let i = 0; i < 5; i++)
        hill(614 + i * 99, 95 + i * 7, i + 29, ["#b65d43a8", "#904040c9", "#702f38", "#3b1f2d", "#171622"][i]);
      for (let i = 0; i < 30; i++) reed(r() * 513 - 80, 1173, 120 + r() * 491, 1, "#171622");
    }
  } else if (id === "ink-trace") {
    box(0, 0, w, h, "#f6edda");
    d.strokeStyle = "#0e30441a";
    d.lineWidth = 1.5;
    for (let i = 0; i < 26; i++) {
      d.beginPath();
      d.arc(1463, 943, 290 + i * 24, 0, PI * 2);
      d.stroke();
    }
    d.fillStyle = "#14364c";
    d.font = "600 184px Georgia";
    d.fillText("91.6", 451, 631);
    d.font = "34px Georgia";
    d.fillText("FM     /     NIGHT TIDE", 460, 400);
    for (let i = 0; i < 13; i++) {
      const z = (42 + r() * 135) * (1 + i * 0.094);
      box(955 + i * 37, 668 - z, 25, z, i < 9 ? "#173851" : "#db512a");
    }
  } else {
    const night = id === "river-fireworks" || id === "sparkler";
    box(
      0,
      0,
      w,
      h,
      grad(
        night ? ["#080e26", "#163765", "#755077", "#ec885b"] : ["#063957", "#287783", "#efc892", "#ee7652"],
        0,
        900,
      ),
    );
    if (night) {
      for (let i = 0; i < 680; i++) disc(r() * w, r() * 660, 0.25 + r() * 1.6, "#ffefcf77");
      clouds("#8798f322");
      haze(941, 532, 736, "#501e582e");
      hill(715, 83, 23, "#293056", 790);
      hill(741, 51, 27, "#101e38", 790);
      for (let i = 0; i < 285; i++) {
        const a = r() * w,
          k = 4 + r() * 36;
        box(a, 789 - k, 5 + r() * 15, k, "#0e1c31");
        if (i % 3 === 0) box(a, 791 - k, 4, 4, "#fbb96f");
      }
      waves(789, "#263f69", "#060e22", "#db8570", 1457);
      sail(1451, 931, 0.67, "#070f22", "#15233c");
      if (id === "sparkler") {
        box(0, 0, w, h, "#09091e66");
        for (let i = 0; i < 131; i++) {
          const x = r() * w,
            y = 611 + r() * 156,
            rad = 3 + 19 * r();
          haze(x, y, rad * 2.3, "#eda54261");
          disc(x, y, rad, i % 2 ? "#ffab4b88" : "#ffe2a161");
        }
        d.lineCap = "round";
        d.lineWidth = 10;
        d.strokeStyle = "#291218";
        d.beginPath();
        d.moveTo(418, 1111);
        d.lineTo(1060, 475);
        d.stroke();
        d.lineWidth = 3;
        d.strokeStyle = "#f9c170";
        d.stroke();
      }
    } else {
      haze(650, 461, 561, "#ffc65ca6");
      disc(641, 510, 175, "#fff6ca");
      clouds("#ffedc180");
      hill(581, 77, 34, "#ad7060", 684);
      hill(603, 59, 32, "#416169", 684);
      hill(635, 46, 16, "#193f52", 684);
      waves(678, "#539793", "#0c2745", "#ffe098", 632);
      sail(700, 759, 0.92, "#0e2438", "#ffe3b0");
      sail(795, 719, 0.43, "#143445", "#ffe9ac");
      for (let i = 0; i < 27; i++) reed(w - r() * 289, 1143, 167 + r() * 560, -1, "#0c2331");
    }
  }
  for (let i = 0; i < 68000; i++) {
    const z = r() * 2.1;
    box(r() * w, r() * h, z * 1.58, z, r() < 0.5 ? "#ffffff1a" : "#09001e19");
  }
  d.restore();
}
