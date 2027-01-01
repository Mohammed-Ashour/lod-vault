const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { JSDOM } = require("jsdom");

const repoRoot = path.join(__dirname, "..");

function loadInpageUi({ chromeStorage = null, chromeOnChanged = null } = {}) {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "https://example.com/",
    pretendToBeVisual: true
  });

  const chrome = chromeStorage || chromeOnChanged
    ? {
        storage: {
          local: {
            get(key) {
              return Promise.resolve(chromeStorage || {});
            }
          },
          onChanged: chromeOnChanged || { addListener() {} }
        },
        runtime: { lastError: null }
      }
    : undefined;

  const context = {
    window: dom.window,
    document: dom.window.document,
    chrome,
    console,
    globalThis: null
  };
  context.globalThis = context;

  const source = fs.readFileSync(path.join(repoRoot, "scripts/inpage-ui.js"), "utf8");
  vm.runInNewContext(source, context, { filename: "scripts/inpage-ui.js" });

  return { dom, context, ui: context.LodVaultInpageUi };
}

test("normalizeTheme accepts only light and dark, everything else becomes empty", () => {
  const { dom, ui } = loadInpageUi();

  // normalizeTheme is not exported directly; test it through setTheme + paint.
  const el = dom.window.document.createElement("div");
  dom.window.document.body.appendChild(el);
  ui.bindTheme(el);

  ui.setTheme("light");
  assert.equal(el.getAttribute("data-lv-theme"), "light");

  ui.setTheme("dark");
  assert.equal(el.getAttribute("data-lv-theme"), "dark");

  // Invalid values normalize to "" which removes the attribute.
  ui.setTheme("blue");
  assert.equal(el.hasAttribute("data-lv-theme"), false);

  ui.setTheme(null);
  assert.equal(el.hasAttribute("data-lv-theme"), false);

  ui.setTheme(undefined);
  assert.equal(el.hasAttribute("data-lv-theme"), false);

  ui.setTheme(42);
  assert.equal(el.hasAttribute("data-lv-theme"), false);

  ui.setTheme("LIGHT");
  assert.equal(el.hasAttribute("data-lv-theme"), false, "case-sensitive");
});

test("bindTheme paints data-lv-theme on the element immediately", () => {
  const { dom, ui } = loadInpageUi();
  const el = dom.window.document.createElement("div");
  dom.window.document.body.appendChild(el);

  // No theme set yet — no attribute.
  ui.bindTheme(el);
  assert.equal(el.hasAttribute("data-lv-theme"), false);

  // After setTheme, the bound element gets painted.
  ui.setTheme("dark");
  assert.equal(el.getAttribute("data-lv-theme"), "dark");
});

test("setTheme repaints all bound roots and drops disconnected ones", () => {
  const { dom, ui } = loadInpageUi();
  const doc = dom.window.document;

  const a = doc.createElement("div");
  const b = doc.createElement("div");
  doc.body.appendChild(a);
  doc.body.appendChild(b);

  ui.bindTheme(a);
  ui.bindTheme(b);
  ui.setTheme("light");
  assert.equal(a.getAttribute("data-lv-theme"), "light");
  assert.equal(b.getAttribute("data-lv-theme"), "light");

  // Disconnect b — it should be dropped from the themed roots.
  b.remove();
  ui.setTheme("dark");
  assert.equal(a.getAttribute("data-lv-theme"), "dark");
  // b is disconnected; setTheme skips it (and removes it from the set).
  // Its attribute is whatever it was before disconnection.
  assert.equal(b.getAttribute("data-lv-theme"), "light");
});

test("setTheme with empty value removes data-lv-theme from all bound roots", () => {
  const { dom, ui } = loadInpageUi();
  const doc = dom.window.document;
  const el = doc.createElement("div");
  doc.body.appendChild(el);

  ui.bindTheme(el);
  ui.setTheme("dark");
  assert.equal(el.getAttribute("data-lv-theme"), "dark");

  ui.setTheme("");
  assert.equal(el.hasAttribute("data-lv-theme"), false);

  ui.setTheme("invalid-value");
  assert.equal(el.hasAttribute("data-lv-theme"), false);
});

test("bindTheme returns the element for chaining", () => {
  const { dom, ui } = loadInpageUi();
  const el = dom.window.document.createElement("div");
  const result = ui.bindTheme(el);
  assert.equal(result, el);
});

test("bindTheme with null returns null", () => {
  const { ui } = loadInpageUi();
  assert.equal(ui.bindTheme(null), null);
});

test("installThemeWatch reads the stored theme from chrome.storage.local", async () => {
  const { dom, ui } = loadInpageUi({
    chromeStorage: { "lodVault.theme": "light" }
  });
  const el = dom.window.document.createElement("div");
  dom.window.document.body.appendChild(el);

  ui.bindTheme(el);
  // The storage.get promise resolves on the next microtask.
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(el.getAttribute("data-lv-theme"), "light");
});

test("installThemeWatch reacts to chrome.storage.onChanged for the theme key", () => {
  const listeners = [];
  const onChanged = {
    addListener(listener) {
      listeners.push(listener);
    }
  };
  const { dom, ui } = loadInpageUi({
    chromeStorage: {},
    chromeOnChanged: onChanged
  });
  const el = dom.window.document.createElement("div");
  dom.window.document.body.appendChild(el);

  ui.bindTheme(el);
  assert.equal(el.hasAttribute("data-lv-theme"), false, "no stored theme");

  // Simulate a storage change.
  assert.equal(listeners.length, 1, "one listener registered");
  listeners[0]({ "lodVault.theme": { oldValue: undefined, newValue: "dark" } }, "local");
  assert.equal(el.getAttribute("data-lv-theme"), "dark");

  // Changes in other areas are ignored.
  listeners[0]({ "lodVault.theme": { oldValue: "dark", newValue: "light" } }, "sync");
  assert.equal(el.getAttribute("data-lv-theme"), "dark", "sync area ignored");

  // Changes to other keys are ignored.
  listeners[0]({ "other.key": { oldValue: "a", newValue: "b" } }, "local");
  assert.equal(el.getAttribute("data-lv-theme"), "dark", "other keys ignored");
});

test("installThemeWatch is idempotent — only one storage listener is registered", () => {
  const listeners = [];
  const onChanged = {
    addListener(listener) {
      listeners.push(listener);
    }
  };
  const { dom, ui } = loadInpageUi({
    chromeStorage: {},
    chromeOnChanged: onChanged
  });

  const a = dom.window.document.createElement("div");
  const b = dom.window.document.createElement("div");
  dom.window.document.body.appendChild(a);
  dom.window.document.body.appendChild(b);

  ui.bindTheme(a);
  ui.bindTheme(b);
  assert.equal(listeners.length, 1, "only one listener despite two bindTheme calls");
});

test("installThemeWatch survives a broken chrome API (extension context gone)", () => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "https://example.com/",
    pretendToBeVisual: true
  });

  const context = {
    window: dom.window,
    document: dom.window.document,
    chrome: {
      storage: {
        local: {
          get() {
            throw new Error("Extension context invalidated");
          }
        }
      }
    },
    console,
    globalThis: null
  };
  context.globalThis = context;

  const source = fs.readFileSync(path.join(repoRoot, "scripts/inpage-ui.js"), "utf8");
  vm.runInNewContext(source, context, { filename: "scripts/inpage-ui.js" });

  const el = dom.window.document.createElement("div");
  dom.window.document.body.appendChild(el);

  // Should not throw.
  context.LodVaultInpageUi.bindTheme(el);
  assert.equal(el.hasAttribute("data-lv-theme"), false);
});

test("iconMarkup returns SVG markup for known icons and throws for unknown", () => {
  const { ui } = loadInpageUi();

  const markup = ui.iconMarkup("star");
  assert.match(markup, /^<svg /);
  assert.match(markup, /class="lv-i lv-i-star"/);
  assert.match(markup, /aria-hidden="true"/);

  const filled = ui.iconMarkup("star", { filled: true });
  assert.match(filled, /is-filled/);

  const withClass = ui.iconMarkup("check", { className: "extra" });
  assert.match(withClass, /extra/);

  assert.throws(() => ui.iconMarkup("nonexistent"), /Unknown icon/);
});

test("setIcon replaces element children with the named icon", () => {
  const { dom, ui } = loadInpageUi();
  const el = dom.window.document.createElement("span");
  el.textContent = "old content";

  ui.setIcon(el, "check");
  assert.equal(el.textContent, "");
  assert.ok(el.querySelector("svg.lv-i-check"), "svg icon is present");

  assert.throws(() => ui.setIcon(el, "nonexistent"), /Unknown icon/);
});

test("names exports the list of available icon names", () => {
  const { ui } = loadInpageUi();
  assert.ok(Array.isArray(ui.names));
  assert.ok(ui.names.includes("star"));
  assert.ok(ui.names.includes("check"));
  assert.ok(ui.names.includes("chevron-right"));
});
