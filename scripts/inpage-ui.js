// Shared helpers for LODVault surfaces injected into lod.lu and other sites
// (article banner, LOD Lens). Content scripts cannot load scripts/icons.js:
// its auto-hydrate would rewrite the host page's own [data-icon] elements.
// So this file carries the subset of icons the in-page surfaces need, with
// the exact same paths (one stroke family), plus the theme binding for
// --lv-* tokens.
(() => {
  if (globalThis.LodVaultInpageUi) return;

  const SVG_NS = "http://www.w3.org/2000/svg";
  // chrome.storage.local key holding "light" | "dark". Extension pages keep
  // the choice in localStorage (blueNightTheme), which content scripts can't
  // read; theme.js mirrors it here. Unset means follow the OS preference.
  const THEME_KEY = "lodVault.theme";

  const ICONS = {
    star: [["path", { d: "M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z" }]],
    check: [["path", { d: "M20 6 9 17l-5-5" }]],
    plus: [["path", { d: "M5 12h14" }], ["path", { d: "M12 5v14" }]],
    x: [["path", { d: "M18 6 6 18" }], ["path", { d: "m6 6 12 12" }]],
    audio: [
      ["path", { d: "M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z" }],
      ["path", { d: "M16 9a5 5 0 0 1 0 6" }],
      ["path", { d: "M19.364 18.364a9 9 0 0 0 0-12.728" }]
    ],
    "chevron-down": [["path", { d: "m6 9 6 6 6-6" }]],
    "chevron-right": [["path", { d: "m9 18 6-6-6-6" }]],
    "external-link": [
      ["path", { d: "M15 3h6v6" }], ["path", { d: "M10 14 21 3" }],
      ["path", { d: "M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" }]
    ],
    pencil: [["path", { d: "M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z" }]]
  };

  function classesFor(name, opts) {
    const classes = ["lv-i", `lv-i-${name}`];
    if (opts.filled) classes.push("is-filled");
    if (opts.className) classes.push(opts.className);
    return classes.join(" ");
  }

  /** Icon as an SVG element (aria-hidden: the control carries the name). */
  function icon(name, opts = {}) {
    const shapes = ICONS[name];
    if (!shapes) throw new Error(`Unknown icon: ${name}`);
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("class", classesFor(name, opts));
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
    for (const [tag, attrs] of shapes) {
      const node = document.createElementNS(SVG_NS, tag);
      for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
      svg.appendChild(node);
    }
    return svg;
  }

  // Minimal HTML escaper for markup strings. This file cannot rely on
  // LodVaultStore.escapeHtml: it also loads in contexts where shared.js has
  // not run yet.
  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  /** Icon as markup, for templates that go through LodVaultStore.setHtml. */
  function iconMarkup(name, opts = {}) {
    const shapes = ICONS[name];
    if (!shapes) throw new Error(`Unknown icon: ${name}`);
    const body = shapes.map(([tag, attrs]) => {
      const attrText = Object.entries(attrs).map(([key, value]) => `${key}="${value}"`).join(" ");
      return `<${tag} ${attrText}></${tag}>`;
    }).join("");
    return `<svg viewBox="0 0 24 24" class="${escapeHtml(classesFor(name, opts))}" aria-hidden="true" focusable="false">${body}</svg>`;
  }

  /** Replace an element's children with one icon. */
  function setIcon(element, name, opts = {}) {
    if (!element) return element;
    element.replaceChildren(icon(name, opts));
    return element;
  }

  function normalizeTheme(value) {
    return value === "light" || value === "dark" ? value : "";
  }

  const themedRoots = new Set();
  let currentTheme = "";
  let themeWatchInstalled = false;

  function paint(element) {
    if (!element) return;
    if (currentTheme) element.setAttribute("data-lv-theme", currentTheme);
    else element.removeAttribute("data-lv-theme");
  }

  function setTheme(value) {
    currentTheme = normalizeTheme(value);
    for (const element of themedRoots) {
      if (element.isConnected === false) {
        themedRoots.delete(element);
        continue;
      }
      paint(element);
    }
  }

  function installThemeWatch() {
    if (themeWatchInstalled) return;
    themeWatchInstalled = true;
    const storage = globalThis.chrome?.storage;
    try {
      storage?.local?.get?.(THEME_KEY, (items) => {
        void globalThis.chrome?.runtime?.lastError;
        setTheme(items?.[THEME_KEY]);
      });
      storage?.onChanged?.addListener?.((changes, areaName) => {
        if (areaName === "local" && changes?.[THEME_KEY]) {
          setTheme(changes[THEME_KEY].newValue);
        }
      });
    } catch {
      // Extension context gone (e.g. after an update): keep the OS preference.
    }
  }

  /** Keep `element`'s data-lv-theme in sync with the user's LODVault theme. */
  function bindTheme(element) {
    if (!element) return element;
    themedRoots.add(element);
    paint(element);
    return element;
  }

  // Read the stored theme once at content-script start, before any root
  // exists, so a bound root's first paint already carries the chosen theme
  // instead of flashing the OS preference while storage.local.get (async)
  // is still in flight.
  installThemeWatch();

  globalThis.LodVaultInpageUi = {
    THEME_KEY,
    ICONS,
    icon,
    iconMarkup,
    setIcon,
    bindTheme,
    setTheme,
    names: Object.keys(ICONS)
  };
})();
