const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { JSDOM } = require("jsdom");

const repoRoot = path.join(__dirname, "..");
const { loadSharedStore } = require("./helpers/loaders");

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function loadShell({ inpageUi = true, storeOverrides = {} } = {}) {
  const dom = new JSDOM("<!doctype html><html><body><button id=\"host-btn\">host</button></body></html>", {
    url: "https://example.com/",
    pretendToBeVisual: true
  });

  dom.window.HTMLElement.prototype.scrollIntoView = function scrollIntoView() {};
  // JSDOM returns an empty DOMRectList from getClientRects(); the shell's
  // restoreFocus() checks .length to decide whether the target is renderable.
  dom.window.HTMLElement.prototype.getClientRects = function getClientRects() {
    return { length: 1, item: () => null, [Symbol.iterator]: [][Symbol.iterator] };
  };
  dom.window.getSelection = () => ({ rangeCount: 0, isCollapsed: true });

  const shared = loadSharedStore();
  const store = {
    escapeHtml,
    setHtml: shared.store.setHtml,
    TRANSLATION_LANGUAGE_ORDER: ["en", "fr", "de"],
    TRANSLATION_LANGUAGE_LABELS: { en: "English", fr: "French", de: "German" },
    ...storeOverrides
  };

  const context = {
    window: dom.window,
    document: dom.window.document,
    location: dom.window.location,
    navigator: dom.window.navigator,
    Event: dom.window.Event,
    KeyboardEvent: dom.window.KeyboardEvent,
    MouseEvent: dom.window.MouseEvent,
    Node: dom.window.Node,
    Element: dom.window.Element,
    HTMLElement: dom.window.HTMLElement,
    LodVaultStore: store,
    console,
    setTimeout: dom.window.setTimeout.bind(dom.window),
    clearTimeout: dom.window.clearTimeout.bind(dom.window),
    globalThis: null
  };

  context.globalThis = context;

  const scripts = [];
  if (inpageUi) scripts.push("scripts/inpage-ui.js");
  scripts.push("scripts/lens-overlay-shell.js");

  for (const relativePath of scripts) {
    const source = fs.readFileSync(path.join(repoRoot, relativePath), "utf8");
    vm.runInNewContext(source, context, { filename: relativePath });
  }

  return {
    dom,
    context,
    store,
    createShell: context.LodVaultLensOverlayShell.createShell,
    getRoot() {
      return dom.window.document.getElementById("lodvault-lens-overlay-root");
    }
  };
}

function pressKey(dom, key, options = {}) {
  const event = new dom.window.KeyboardEvent("keydown", {
    key,
    bubbles: true,
    cancelable: true,
    ...options
  });
  dom.window.document.dispatchEvent(event);
  return event;
}

test("lens overlay panel is an aria-modal dialog labelled by the brand", () => {
  const { createShell, getRoot } = loadShell();
  const shell = createShell();
  shell.ensureRoot();

  const panel = getRoot().querySelector(".lodvault-lens-panel");
  assert.ok(panel, "expected the panel");
  assert.equal(panel.getAttribute("role"), "dialog");
  assert.equal(panel.getAttribute("aria-modal"), "true");
  assert.equal(panel.getAttribute("aria-labelledby"), "lodvault-lens-title");
  assert.ok(getRoot().querySelector("#lodvault-lens-title"), "expected the labelling element");
});

test("lens overlay close button carries an accessible name", () => {
  const { createShell, getRoot } = loadShell();
  const shell = createShell();
  shell.ensureRoot();

  const closeButton = getRoot().querySelector(".lodvault-lens-close");
  assert.ok(closeButton, "expected the close button");
  assert.equal(closeButton.getAttribute("aria-label"), "Close LOD Lens");
});

test("focus trap keeps Tab inside the overlay panel", () => {
  const { dom, createShell, getRoot, context } = loadShell();
  const shell = createShell();
  shell.ensureRoot();

  // Render a word entry so the result area (with its buttons and link) is visible.
  shell.renderWordEntry({
    entry: {
      id: "HAUS1",
      word: "Haus",
      url: "https://lod.lu/artikel/HAUS1",
      translations: { en: "house" }
    },
    savedEntry: null,
    store: context.LodVaultStore
  });
  shell.show();

  const root = getRoot();
  const panel = root.querySelector(".lodvault-lens-panel");
  const closeButton = root.querySelector(".lodvault-lens-close");

  // show() moves focus to the close button (first focusable in the panel).
  assert.equal(dom.window.document.activeElement, closeButton);

  // Tab from the last focusable element wraps to the first.
  const focusable = Array.from(panel.querySelectorAll(
    'button:not([disabled]):not([hidden]), a[href], textarea:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])'
  )).filter((el) => !el.closest(".is-hidden, [hidden]"));
  assert.ok(focusable.length >= 2, "expected multiple focusable elements");

  const last = focusable[focusable.length - 1];
  last.focus();
  assert.equal(dom.window.document.activeElement, last);

  const tabEvent = pressKey(dom, "Tab");
  assert.equal(tabEvent.defaultPrevented, true, "Tab on last element is prevented");
  assert.equal(dom.window.document.activeElement, focusable[0], "focus wraps to first");

  // Shift+Tab from the first wraps to the last.
  const shiftTabEvent = pressKey(dom, "Tab", { shiftKey: true });
  assert.equal(shiftTabEvent.defaultPrevented, true, "Shift+Tab on first element is prevented");
  assert.equal(dom.window.document.activeElement, last, "focus wraps to last");
});

test("focus trap pulls focus back when it escapes the panel", () => {
  const { dom, createShell, getRoot } = loadShell();
  const shell = createShell();
  shell.ensureRoot();
  shell.show();

  const root = getRoot();
  const panel = root.querySelector(".lodvault-lens-panel");
  const hostButton = dom.window.document.getElementById("host-btn");

  // Focus is outside the panel (on the host page).
  hostButton.focus();
  assert.equal(dom.window.document.activeElement, hostButton);
  assert.equal(panel.contains(dom.window.document.activeElement), false);

  const tabEvent = pressKey(dom, "Tab");
  assert.equal(tabEvent.defaultPrevented, true, "Tab outside panel is prevented");
  assert.ok(panel.contains(dom.window.document.activeElement), "focus is pulled back inside");
});

test("focus trap does nothing when the overlay is not visible", () => {
  const { dom, createShell, getRoot } = loadShell();
  const shell = createShell();
  shell.ensureRoot();
  // Not calling show() — root lacks .is-visible.

  const hostButton = dom.window.document.getElementById("host-btn");
  hostButton.focus();

  const tabEvent = pressKey(dom, "Tab");
  assert.equal(tabEvent.defaultPrevented, false, "Tab is not intercepted when hidden");
  assert.equal(dom.window.document.activeElement, hostButton, "focus is untouched");
});

test("Escape closes the overlay and restores focus to the previously focused element", () => {
  const { dom, createShell, getRoot } = loadShell();
  const hostButton = dom.window.document.getElementById("host-btn");
  hostButton.focus();

  let closeCalls = 0;
  const shell = createShell({
    onClose() {
      closeCalls += 1;
      shell.close();
    }
  });
  shell.ensureRoot();
  shell.show();

  const root = getRoot();
  assert.ok(root.classList.contains("is-visible"));
  assert.notEqual(dom.window.document.activeElement, hostButton, "focus moved into the overlay");

  const escapeEvent = pressKey(dom, "Escape");
  assert.equal(escapeEvent.defaultPrevented, false, "Escape is not preventDefault-ed");
  assert.equal(closeCalls, 1, "onClose handler was called");
  assert.equal(root.classList.contains("is-visible"), false, "overlay is hidden");
  assert.equal(dom.window.document.activeElement, hostButton, "focus restored to host button");
});

test("Escape does nothing when the overlay is not visible", () => {
  const { dom, createShell } = loadShell();
  let closeCalls = 0;
  const shell = createShell({
    onClose() {
      closeCalls += 1;
    }
  });
  shell.ensureRoot();
  // Not visible.

  pressKey(dom, "Escape");
  assert.equal(closeCalls, 0, "onClose is not called when hidden");
});

test("accordion header click toggles aria-expanded and the open class", () => {
  const { dom, createShell, getRoot } = loadShell();
  const shell = createShell();
  shell.ensureRoot();
  shell.show();

  const root = getRoot();

  // Inject a minimal accordion structure into the sentence area.
  const sentence = root.querySelector(".lodvault-lens-sentence");
  sentence.classList.remove("is-hidden");
  shell.renderSentence(`
    <div class="lodvault-lens-accordion-item" data-word-idx="0">
      <button type="button" class="lodvault-lens-accordion-header" aria-expanded="false">Word</button>
      <div class="lodvault-lens-accordion-body"><div class="lodvault-lens-accordion-inner">Body</div></div>
    </div>
    <div class="lodvault-lens-accordion-item" data-word-idx="1">
      <button type="button" class="lodvault-lens-accordion-header" aria-expanded="false">Word2</button>
      <div class="lodvault-lens-accordion-body"><div class="lodvault-lens-accordion-inner">Body2</div></div>
    </div>
  `);

  const header = root.querySelector('.lodvault-lens-accordion-item[data-word-idx="0"] .lodvault-lens-accordion-header');
  const item = header.closest(".lodvault-lens-accordion-item");
  assert.ok(header, "expected accordion header");
  assert.equal(header.getAttribute("aria-expanded"), "false");
  assert.equal(item.classList.contains("lodvault-lens-accordion-open"), false);

  // Click opens.
  header.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
  assert.equal(header.getAttribute("aria-expanded"), "true");
  assert.equal(item.classList.contains("lodvault-lens-accordion-open"), true);

  // Click again closes.
  header.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
  assert.equal(header.getAttribute("aria-expanded"), "false");
  assert.equal(item.classList.contains("lodvault-lens-accordion-open"), false);
});

test("bulk toggle expands and collapses all accordion items with aria-expanded sync", () => {
  const { dom, createShell, getRoot } = loadShell();
  const shell = createShell();
  shell.ensureRoot();
  shell.show();

  const root = getRoot();
  shell.renderSentence(`
    <div class="lodvault-lens-sentence-bulk">
      <button type="button" class="lodvault-lens-bulk-toggle toggle-pill" aria-pressed="false">
        <span class="toggle-pill-icon" aria-hidden="true"></span>
        <span class="toggle-pill-label">Expand all</span>
      </button>
    </div>
    <div class="lodvault-lens-sentence-words">
      <div class="lodvault-lens-accordion-item" data-word-idx="0">
        <button type="button" class="lodvault-lens-accordion-header" aria-expanded="false">A</button>
        <div class="lodvault-lens-accordion-body"></div>
      </div>
      <div class="lodvault-lens-accordion-item" data-word-idx="1">
        <button type="button" class="lodvault-lens-accordion-header" aria-expanded="false">B</button>
        <div class="lodvault-lens-accordion-body"></div>
      </div>
    </div>
  `);

  const bulkToggle = root.querySelector(".lodvault-lens-bulk-toggle");
  const headers = root.querySelectorAll(".lodvault-lens-accordion-header");
  assert.ok(bulkToggle, "expected bulk toggle");
  assert.equal(headers.length, 2);

  // Expand all.
  bulkToggle.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
  headers.forEach((h) => assert.equal(h.getAttribute("aria-expanded"), "true"));
  assert.equal(bulkToggle.getAttribute("aria-pressed"), "true");
  assert.equal(bulkToggle.querySelector(".toggle-pill-label").textContent, "Collapse all");

  // Collapse all.
  bulkToggle.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
  headers.forEach((h) => assert.equal(h.getAttribute("aria-expanded"), "false"));
  assert.equal(bulkToggle.getAttribute("aria-pressed"), "false");
  assert.equal(bulkToggle.querySelector(".toggle-pill-label").textContent, "Expand all");
});

test("buildTranslationsMarkup renders a dl with only non-empty languages in order", () => {
  const { context } = loadShell();
  // Access the internal function via the module scope — it is not exported,
  // so we test it indirectly through renderWordEntry.
  const { createShell, getRoot } = loadShell();
  const shell = createShell();
  shell.ensureRoot();

  shell.renderWordEntry({
    entry: {
      id: "HAUS1",
      word: "Haus",
      url: "https://lod.lu/artikel/HAUS1",
      translations: { en: "house", fr: "maison", de: "" }
    },
    savedEntry: null,
    store: context.LodVaultStore
  });

  const root = getRoot();
  const dl = root.querySelector(".lodvault-lens-translations");
  assert.ok(dl, "expected a translations dl");
  const dts = dl.querySelectorAll("dt");
  const dds = dl.querySelectorAll("dd");
  assert.equal(dts.length, 2, "only non-empty languages appear");
  assert.equal(dts[0].textContent, "EN");
  assert.equal(dts[1].textContent, "FR");
  assert.equal(dds[0].textContent, "house");
  assert.equal(dds[1].textContent, "maison");
});

test("buildTranslationsMarkup returns empty string when no translations exist", () => {
  const { context, createShell, getRoot } = loadShell();
  const shell = createShell();
  shell.ensureRoot();

  shell.renderWordEntry({
    entry: {
      id: "HAUS1",
      word: "Haus",
      url: "https://lod.lu/artikel/HAUS1",
      translations: {}
    },
    savedEntry: null,
    store: context.LodVaultStore
  });

  const root = getRoot();
  assert.equal(root.querySelector(".lodvault-lens-translations"), null);
});

test("upgradeGlyphIcons replaces meaning-toggle-arrow glyphs with chevron icons", () => {
  const { createShell, getRoot } = loadShell();
  const shell = createShell();
  shell.ensureRoot();
  shell.show();

  const root = getRoot();
  shell.renderSentence(`
    <div class="meaning-toggle-arrow">▶</div>
    <div class="meaning-toggle-arrow"><svg class="lv-i"></svg></div>
  `);

  const arrows = root.querySelectorAll(".meaning-toggle-arrow");
  assert.equal(arrows.length, 2);

  // First arrow had a glyph, now has an svg icon and aria-hidden.
  assert.ok(arrows[0].querySelector("svg.lv-i"), "glyph replaced with icon");
  assert.equal(arrows[0].getAttribute("aria-hidden"), "true");
  assert.equal(arrows[0].textContent.trim(), "", "glyph text removed");

  // Second arrow already had an icon — left untouched.
  assert.ok(arrows[1].querySelector("svg.lv-i"), "existing icon preserved");
});

test("ensureRoot calls bindTheme on the root when LodVaultInpageUi is present", () => {
  const { createShell, getRoot, context } = loadShell({ inpageUi: true });
  const shell = createShell();
  const root = shell.ensureRoot();

  assert.ok(context.LodVaultInpageUi, "expected LodVaultInpageUi to be loaded");
  // bindTheme adds the root to the themedRoots set and paints data-lv-theme.
  // With no theme set, the attribute should be absent.
  assert.equal(root.hasAttribute("data-lv-theme"), false);

  // Setting a theme should paint it on the bound root.
  context.LodVaultInpageUi.setTheme("dark");
  assert.equal(root.getAttribute("data-lv-theme"), "dark");
});

test("ensureRoot works without LodVaultInpageUi (optional dependency)", () => {
  const { createShell, getRoot } = loadShell({ inpageUi: false });
  const shell = createShell();
  const root = shell.ensureRoot();
  assert.ok(root, "root is created even without inpage-ui");
  assert.ok(root.querySelector(".lodvault-lens-panel"), "panel exists");
});
