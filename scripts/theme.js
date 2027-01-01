(() => {
  const KEY = "blueNightTheme";
  const THEME_BRIDGE_KEY = "lodVault.theme";
  const SWITCHING_CLASS = "theme-switching";
  let fade = null;

  function syncControls(light) {
    const label = light ? "Switch to dark" : "Switch to light";
    document.querySelectorAll(".theme-btn").forEach((button) => {
      const icon = light ? "moon" : "sun";
      // Target the icon slot so the visible text label beside the glyph
      // survives the swap.
      const slot = button.querySelector(".nav-btn-icon") || button;
      if (globalThis.LodIcons) {
        if (!slot.querySelector(`.i-${icon}`)) globalThis.LodIcons.setIcon(slot, icon);
      } else {
        slot.textContent = light ? "☾" : "☀";
      }
      button.title = label;
      button.setAttribute("aria-label", `Theme — ${label}`);
    });
  }

  // Compositor-only crossfade: the old page colour is painted once on a fixed
  // overlay and its opacity animates out, so the palette swap underneath never
  // has to animate a single painted property.
  function fadeOut(oldPageColor) {
    fade?.remove();
    const overlay = document.createElement("div");
    overlay.className = "theme-fade";
    overlay.style.background = oldPageColor;
    overlay.addEventListener("animationend", () => {
      overlay.remove();
      if (fade === overlay) fade = null;
    }, { once: true });
    document.body.appendChild(overlay);
    fade = overlay;
  }

  function persistTheme(light) {
    const value = light ? "light" : "dark";
    try {
      localStorage.setItem(KEY, value);
    } catch {
      // Theme still works for this page when storage is unavailable.
    }
    // Mirror to chrome.storage.local so content scripts (banner, Lens) follow.
    try {
      globalThis.chrome?.storage?.local?.set?.({ [THEME_BRIDGE_KEY]: value });
    } catch {
      // Content scripts keep following the OS preference when storage is unavailable.
    }
  }

  function applyTheme(light, { animate = false } = {}) {
    const root = document.documentElement;
    const changed = root.classList.contains("light") !== light;

    if (changed) {
      const oldPage = animate
        ? getComputedStyle(root).getPropertyValue("--page").trim() ||
          getComputedStyle(document.body).backgroundColor
        : "";
      // Suppress transitions for the one paint that carries the palette change;
      // otherwise every themed property animates on the main thread for ~150ms.
      root.classList.add(SWITCHING_CLASS);
      root.classList.toggle("light", light);
      if (animate && oldPage) fadeOut(oldPage);
      requestAnimationFrame(() =>
        requestAnimationFrame(() => root.classList.remove(SWITCHING_CLASS))
      );
      persistTheme(light);
    }

    syncControls(light);
  }

  applyTheme(document.documentElement.classList.contains("light"));

  // Sync a previously saved choice to chrome.storage.local on load so content
  // scripts pick it up without waiting for the next toggle.
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === "light" || saved === "dark") {
      globalThis.chrome?.storage?.local?.set?.({ [THEME_BRIDGE_KEY]: saved });
    }
  } catch {
    // Storage unavailable: content scripts follow the OS preference.
  }
  document.querySelectorAll(".theme-btn").forEach((button) => {
    button.addEventListener("click", () => {
      applyTheme(!document.documentElement.classList.contains("light"), { animate: true });
    });
  });
})();
