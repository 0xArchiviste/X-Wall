// Runs in <head> before first paint: re-applies the last theme the popup
// used (cached in localStorage), so a dark X never flashes a white popup.
(() => {
  try {
    const t = JSON.parse(localStorage.getItem("xwallTheme") || "null");
    if (!t || !t.tokens) return;
    const root = document.documentElement;
    for (const [k, v] of Object.entries(t.tokens)) root.style.setProperty(k, v);
    root.style.colorScheme = t.mode === "light" ? "light" : "dark";
    root.dataset.theme = t.mode;
    if (t.fontCss) {
      const style = document.createElement("style");
      style.id = "xwall-font";
      style.textContent = t.fontCss;
      document.head.append(style);
      root.style.setProperty("--font-ui", t.fontStack);
    }
  } catch { /* first run: CSS fallback */ }
})();
