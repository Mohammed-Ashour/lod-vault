try {
  const saved = localStorage.getItem("blueNightTheme");
  const prefersLight = !saved && globalThis.matchMedia?.("(prefers-color-scheme: light)").matches;
  if (saved === "light" || prefersLight) {
    document.documentElement.classList.add("light");
  }
} catch {
  // Private mode or restricted storage: keep the default dark theme.
}
