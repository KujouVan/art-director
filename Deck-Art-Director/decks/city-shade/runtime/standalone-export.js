// Authoring only. Build an audience copy from a clean, detached snapshot.
// Never enumerate a project directory for output: only referenced files are read.
(() => {
  "use strict";
  const base = new URL(".", location.href);
  const folderName = decodeURIComponent(base.pathname.split("/").at(-2));
  const fileName = decodeURIComponent(location.pathname.split("/").at(-1));
  const contentTypes = {
    woff: "font/woff", woff2: "font/woff2", ttf: "font/ttf", otf: "font/otf",
    svg: "image/svg+xml", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png",
    webp: "image/webp", gif: "image/gif", avif: "image/avif", ico: "image/x-icon",
    wav: "audio/wav", mp3: "audio/mpeg", m4a: "audio/mp4", ogg: "audio/ogg",
    webm: "video/webm", mp4: "video/mp4", vtt: "text/vtt",
  };
  let directory;

  function pickFiles() {
    return new Promise((resolve, reject) => {
      const input = document.createElement("input");
      input.type = "file";
      input.webkitdirectory = true;
      input.oncancel = () => reject(new DOMException("取消", "AbortError"));
      input.onchange = () => {
        const files = new Map(Array.from(input.files, file => [file.webkitRelativePath, file]));
        resolve(async relative => {
          const file = files.get(folderName + "/" + relative);
          if (!file) throw Error(relative);
          return file;
        });
      };
      input.click();
    });
  }

  async function openProject(report) {
    if (location.protocol !== "file:") return null;
    if (directory && await directory.queryPermission({mode:"read"}) !== "granted") directory = null;
    if (!directory) report("请选择当前工程文件夹「" + folderName + "」");
    let read;
    let handle = directory;
    if (!handle && window.showDirectoryPicker) {
      try {
        handle = await window.showDirectoryPicker({id:"dad-publish", mode:"read"});
      } catch (error) {
        if (error.name !== "SecurityError" || !navigator.userActivation.isActive) throw error;
      }
    }
    if (handle) {
      if (handle.name === folderName) {
        read = async relative => {
          const parts = relative.split("/");
          const leaf = parts.pop();
          let current = handle;
          for (const name of parts) current = await current.getDirectoryHandle(name);
          return (await current.getFileHandle(leaf)).getFile();
        };
        directory = handle;
      }
    } else {
      read = await pickFiles();
    }
    try {
      if (!read) throw Error();
      await read(fileName);
    } catch {
      directory = null;
      throw Error("请选择包含 " + fileName + " 的「" + folderName + "」文件夹");
    }
    return read;
  }

  function relativePath(url) {
    if (!url.href.startsWith(base.href)) throw Error("资源超出工程目录 " + url.pathname);
    const parts = url.pathname.slice(base.pathname.length).split("/").map(decodeURIComponent);
    if (parts.some(part => !part || part === "." || part === ".." || /[\\\/:\0]/.test(part)))
      throw Error("无效的工程路径");
    return parts.join("/");
  }

  function resources(read) {
    const cache = new Map();
    async function load(url, binary) {
      const remote = url.protocol === "https:" && url.origin !== location.origin;
      const path = remote || url.protocol === "blob:" ? url.href : relativePath(url);
      let blob;
      try {
        if (read && url.protocol === "file:") blob = await read(path);
        else {
          const response = await fetch(url, {credentials: "same-origin", redirect: "error"});
          if (!response.ok) throw Error();
          blob = await response.blob();
        }
        if (!binary) return await blob.text();
        const type = contentTypes[url.pathname.split(".").pop().toLowerCase()] || blob.type;
        return await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onerror = reject;
          reader.onload = () => resolve(reader.result);
          reader.readAsDataURL(blob.slice(0, blob.size, type));
        });
      } catch {
        throw Error("无法读取 " + path.slice(0, 140) + "，请检查工程文件或把外部资源下载到本地");
      }
    }
    function get(url, binary) {
      const key = (binary ? "b" : "t") + url.href;
      if (!cache.has(key)) cache.set(key, load(url, binary));
      return cache.get(key);
    }
    async function embed(raw, parent = base) {
      if (!raw || /^(?:data:|#)/i.test(raw)) return raw;
      const url = new URL(raw, parent);
      const fragment = url.hash;
      url.hash = "";
      return await get(url, true) + fragment;
    }
    return {embed, text: url => get(url, false)};
  }

  // Match against the original string only, never against replacement data.
  async function replace(source, pattern, fn) {
    const parts = [];
    let start = 0;
    for (const match of source.matchAll(pattern)) {
      parts.push(source.slice(start, match.index), await fn(...match));
      start = match.index + match[0].length;
    }
    parts.push(source.slice(start));
    return parts.join("");
  }

  async function css(source, parent, files, parents = []) {
    const tokens = /\/\*[\s\S]*?\*\/|@import\s+(?:url\(\s*)?(?:"([^"]+)"|'([^']+)'|([^\s;)]+))\s*\)?\s*([^;]*);|url\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*?))\s*\)/gi;
    return replace(source, tokens, async (token, a, b, c, media, d, e, f) => {
      if (token.startsWith("/*")) return token;
      if (a || b || c) {
        const url = new URL(a || b || c, parent);
        if (parents.includes(url.href)) throw Error("样式表循环引用 " + url.pathname);
        const nested = await css(await files.text(url), url, files, [...parents, url.href]);
        return media ? "@media " + media + "{" + nested + "}" : nested;
      }
      const raw = d ?? e ?? f;
      if (!raw || /^(?:data:|#)/i.test(raw)) return token;
      return 'url("' + await files.embed(raw, parent) + '")';
    });
  }

  const authorScript = /\/runtime\/(?:html-deck-editor|motion-studio|motion-links|standalone-export|vanilla-picker|html-to-image|jszip\.min|jspdf\.umd\.min)\.js$/i;
  const authorStyles = /\/runtime\/(?:html-deck-editor|motion-studio|vanilla-picker)\.css$/i;
  function stripEditor(root) {
    root.querySelectorAll("#speaker-notes, #html-deck-editor-export-assets, [data-deck-stage-print-style], [data-dad-transient], [data-dad-author-hint], base, link[rel~=preload], link[rel~=modulepreload], link[rel~=preconnect], link[rel~=prefetch]").forEach(el => el.remove());
    for (const script of root.querySelectorAll("script")) {
      const src = script.getAttribute("src");
      if (src ? authorScript.test(new URL(src, base).pathname) :
          script.hasAttribute("data-html-deck-editor-runtime") || /\b(?:mountHtmlDeckEditor|HtmlDeckEditor\.mount)\b/.test(script.textContent))
        script.remove();
    }
    for (const link of root.querySelectorAll("link[href]")) {
      if (authorStyles.test(new URL(link.getAttribute("href"), base).pathname)) link.remove();
    }
    for (const el of root.querySelectorAll("*")) {
      for (const attr of el.getAttributeNames()) {
        if (/^(?:data-html-deck-editor|data-edit-stage-|data-editable|data-editor-|data-ai-|data-deck-print-page)/.test(attr))
          el.removeAttribute(attr);
      }
      if (el.hasAttribute("contenteditable")) el.removeAttribute("contenteditable");
    }
    const stage = root.querySelector("deck-stage");
    if (!stage) throw Error("未找到 Anchor 演示舞台");
    for (const [i, slide] of [...stage.querySelectorAll(":scope > section")].entries()) {
      slide.toggleAttribute("data-deck-active", !i);
      slide.classList.toggle("active", !i);
      slide.classList.toggle("visible", !i);
    }
    root.dataset.dadPlayback = "standalone";
  }

  // E bakes added and moved layers into normal CSS. Reuse only the animation
  // keyframes, without shipping the inspector, its styles or its event handlers.
  async function keepEntrances(root, files) {
    const targets = root.querySelectorAll("[data-edit-anim]");
    if (!targets.length) return;
    const source = await files.text(new URL("runtime/html-deck-editor.css", base));
    const frames = source.match(/\/\* @entry-keyframes \*\/([\s\S]*?)\/\* @end-keyframes \*\//)?.[1];
    if (!frames) throw Error("缺少入场动画样式，请检查工程的 runtime 版本");
    const names = new Map([...frames.matchAll(/@keyframes editorPreview(\w+)/g)].map(([,name])=>[name.toLowerCase(), name]));
    for (const el of targets) {
      const type = el.dataset.editAnim;
      el.classList.remove("editor-anim-" + type);
      if (type === "none") el.style.setProperty("animation", "none", "important");
      else if (names.has(type)) {
        el.dataset.dadEntry = names.get(type);
        el.style.setProperty("--dad-entry", "dadEntry" + names.get(type));
        el.style.setProperty("--dad-duration", (Number(el.dataset.editDuration) || 640) + "ms");
        el.style.setProperty("--dad-delay", (Number(el.dataset.editDelay) || 0) + "ms");
        if (el.style.getPropertyPriority("transform") === "important") {
          const transform = el.style.transform;
          el.style.setProperty("--dad-base-transform", transform);
          el.style.setProperty("transform", transform);
          el.style.removeProperty("animation");
          if (el.style.opacity === "1") el.style.removeProperty("opacity");
        }
      }
      for (const name of ["anim","order","duration","delay"]) {
        el.removeAttribute("data-edit-" + name);
        el.style.removeProperty("--edit-" + name);
      }
    }
    const style = document.createElement("style");
    style.textContent = frames.replaceAll("editorPreview", "dadEntry").replaceAll("--edit-", "--dad-") +
      "@media screen and (prefers-reduced-motion:no-preference) {" +
      "[data-deck-active] [data-dad-entry]:is(:not([data-step]), [data-step-shown]) {" +
      "animation:var(--dad-entry) var(--dad-duration) var(--ease-out-expo,cubic-bezier(.16,1,.3,1)) var(--dad-delay) backwards !important;}}";
    root.querySelector("head").append(style);
  }

  async function inlineScripts(root, files) {
    for (const script of root.querySelectorAll("script")) {
      const raw = script.getAttribute("src");
      if (raw?.startsWith("data:")) continue;
      const url = raw && new URL(raw, base);
      let source = script.textContent;
      if (url) {
        const path = relativePath(url);
        source = await files.text(url);
        if (path === "runtime/click-presenter.js" || path === "runtime/dad-cues.js") {
          if (!source.includes("/* @author-only */")) throw Error("请使用当前工程配套的 runtime 文件夹");
          source = source.replace(/\/\* @author-only \*\/[\s\S]*?\/\* @end-author \*\//g, "");
          if (/window\.(DeckMotionStudio|DadControls)|dadEditBtn|dadMotionBtn/.test(source))
            throw Error("放映脚本仍含编辑入口，请检查工程版本");
        }
        if (path === "runtime/dad-components.js") {
          const notice = await files.text(new URL("dad-components.NOTICE.md", url));
          const license = await files.text(new URL("dad-components.LICENSE.txt", url));
          source += "\n/*\n" + (notice + "\n" + license).replaceAll("*/", "* /") + "\n*/";
        }
        for (const attr of ["src","crossorigin","integrity","defer","async"]) script.removeAttribute(attr);
      }
      // Several Canvas decks load their soundtrack only on a deliberate replay.
      // Preserve authored timing and audio policy, changing just the local URL.
      if (!url || !relativePath(url).startsWith("runtime/")) {
        source = await replace(source, /(["'\x60])((?:\.\/)?assets\/[^"'\\\x60\r\n?#]{1,512}\.(?:wav|mp3|mp4|ogg|m4a|webm|avif|png|jpe?g|gif|svg|webp|ttf|otf|woff2?)(?:[?#][^"'\\\x60\r\n]*)?)\1/gi,
          async (_, quote, path) => quote + await files.embed(path) + quote);
      }
      // Classic script execution stays in document order, before DOMContentLoaded.
      script.textContent = source.replace(/<\/script/gi, match => "<\\/" + match.slice(2));
    }
  }

  async function inlineStyles(root, files) {
    const styles = [...root.querySelectorAll('style,link[rel~="stylesheet"][href]')];
    for (const el of styles) {
      const raw = el.getAttribute("href");
      const url = raw ? new URL(raw, base) : base;
      const source = raw ? await files.text(url) : el.textContent;
      const style = raw ? document.createElement("style") : el;
      if (el.media) style.media = el.media;
      style.textContent = (await css(source, url, files)).replace(/<\/style/gi, "<\\/style");
      if (raw) el.replaceWith(style);
    }
    for (const el of root.querySelectorAll("[style]")) {
      const text = el.getAttribute("style");
      if (/url\(/i.test(text)) el.setAttribute("style", await css(text, base, files));
    }
  }

  async function inlineMedia(root, files) {
    const attrs = [
      ["img, audio, video, source, track, input[type=image]", "src"],
      ["video", "poster"], ["image, use, link[rel~=icon]", "href"], ["image, use", "xlink:href"],
      ["body,td,table","background"],
    ];
    for (const [selector, name] of attrs) {
      for (const el of root.querySelectorAll(selector)) {
        const value = el.getAttribute(name);
        if (value) el.setAttribute(name, await files.embed(value));
      }
    }
    for (const el of root.querySelectorAll("img[srcset], source[srcset]")) {
      const set = el.getAttribute("srcset");
      el.setAttribute("srcset", await replace(set, /(\s*)(data:[^\s]+|[^\s,]+)([^,]*)(,|$)/gi,
        async (_, space, url, descriptor, end) => space + await files.embed(url) + descriptor + end));
    }
    for (const el of root.querySelectorAll("svg [fill],svg [stroke],svg [filter]")) {
      for (const name of ["fill","stroke","filter"]) {
        const value = el.getAttribute(name);
        if (value?.includes("url(")) el.setAttribute(name, await css(value, base, files));
      }
    }
    if (root.querySelector("iframe[src],object[data],embed[src],script[type=module]"))
      throw Error("页面包含外部嵌入或模块脚本，请先改为本地普通脚本或媒体");
  }

  window.DeckPublish = async (root, report) => {
    stripEditor(root);
    const files = resources(await openProject(report));
    report("正在嵌入字体与样式…");
    await keepEntrances(root, files);
    await inlineStyles(root, files);
    report("正在嵌入图片与音视频…");
    await inlineMedia(root, files);
    report("正在打包放映代码…");
    await inlineScripts(root, files);
    return "<!doctype html>\n" + root.outerHTML;
  };
})();
