/* Keep the original interface usable without the optional compiled assets. */
(() => {
  if (new URLSearchParams(location.search).get("classic") === "1") return;
  const root = document.documentElement;
  const reveal = () => root.classList.remove("ad-pending");
  if (["", "#projects", "#new"].includes(location.hash)) {
    root.classList.add("ad-pending");
    try { if (localStorage.getItem("art-director.studioTheme") === "dark") root.classList.add("ad-night"); } catch {}
  }
  setTimeout(reveal, 1800);
  const css = document.createElement("link");
  css.rel = "stylesheet";
  css.href = "/workbench/home.css";
  css.onerror = reveal;
  css.onload = () => {
    const start = () => import("/workbench/home.js").catch(reveal);
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, {once:true});
    else start();
  };
  document.head.append(css);
})();
