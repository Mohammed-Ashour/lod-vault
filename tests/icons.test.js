const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { JSDOM } = require("jsdom");

const repoRoot = path.join(__dirname, "..");

function loadIcons({ html = "<!doctype html><html><body></body></html>", warnings = [] } = {}) {
  const dom = new JSDOM(html, {
    url: "https://extension.test/pages/popup.html",
    pretendToBeVisual: true
  });

  const context = {
    document: dom.window.document,
    console: {
      warn(...args) {
        warnings.push(args);
      },
      log() {},
      error() {}
    },
    globalThis: null
  };
  context.globalThis = context;

  const source = fs.readFileSync(path.join(repoRoot, "scripts/icons.js"), "utf8");
  vm.runInNewContext(source, context, { filename: "scripts/icons.js" });

  return { dom, context, icons: context.LodIcons, warnings };
}

test("hydrate replaces data-icon spans with SVG elements", () => {
  const { dom, icons } = loadIcons({
    html: `<!doctype html><html><body>
      <span data-icon="star"></span>
      <span data-icon="check" data-icon-size="sm"></span>
      <span data-icon="plus" data-icon-filled="true"></span>
    </body></html>`
  });

  icons.hydrate(dom.window.document);

  const svgs = dom.window.document.querySelectorAll("svg.i");
  assert.equal(svgs.length, 3, "all three spans replaced");
  assert.ok(dom.window.document.querySelector("svg.i-star"));
  assert.ok(dom.window.document.querySelector("svg.i-check.i-sm"));
  assert.ok(dom.window.document.querySelector("svg.i-plus.is-filled"));
  assert.equal(dom.window.document.querySelectorAll("[data-icon]").length, 0, "no data-icon spans remain");
});

test("hydrate warns and skips unknown icon names while still hydrating valid ones", () => {
  const warnings = [];
  const { dom, icons } = loadIcons({
    html: `<!doctype html><html><body>
      <span data-icon="star"></span>
      <span data-icon="nonexistent-icon"></span>
      <span data-icon="check"></span>
    </body></html>`,
    warnings
  });

  icons.hydrate(dom.window.document);

  // The unknown icon was skipped with a warning.
  assert.equal(warnings.length, 1, "one warning logged");
  assert.match(String(warnings[0][0]), /Skipping unknown icon "nonexistent-icon"/);

  // The unknown span is left in place.
  const skipped = dom.window.document.querySelector('[data-icon="nonexistent-icon"]');
  assert.ok(skipped, "unknown icon span is left untouched");
  assert.equal(skipped.tagName, "SPAN", "still a span, not replaced");

  // Valid icons before and after the unknown one still hydrate.
  assert.ok(dom.window.document.querySelector("svg.i-star"), "star hydrated");
  assert.ok(dom.window.document.querySelector("svg.i-check"), "check hydrated");
  assert.equal(dom.window.document.querySelectorAll("svg.i").length, 2, "two valid icons hydrated");
});

test("hydrate does not throw when every icon is unknown", () => {
  const warnings = [];
  const { dom, icons } = loadIcons({
    html: `<!doctype html><html><body>
      <span data-icon="fake-1"></span>
      <span data-icon="fake-2"></span>
    </body></html>`,
    warnings
  });

  assert.doesNotThrow(() => icons.hydrate(dom.window.document));
  assert.equal(warnings.length, 2, "one warning per unknown icon");
  assert.equal(dom.window.document.querySelectorAll("svg.i").length, 0, "no icons hydrated");
  assert.equal(dom.window.document.querySelectorAll("[data-icon]").length, 2, "both spans remain");
});

test("hydrate passes size and filled options through to the icon", () => {
  const { dom, icons } = loadIcons({
    html: `<!doctype html><html><body>
      <span data-icon="star" data-icon-size="lg" data-icon-filled="true"></span>
    </body></html>`
  });

  icons.hydrate(dom.window.document);

  const svg = dom.window.document.querySelector("svg.i-star");
  assert.ok(svg, "icon hydrated");
  assert.ok(svg.classList.contains("i-lg"), "size class applied");
  assert.ok(svg.classList.contains("is-filled"), "filled class applied");
});

test("icon() throws for unknown names but hydrate() catches it", () => {
  const { icons } = loadIcons();

  assert.throws(() => icons.icon("nonexistent"), /Unknown icon: nonexistent/);
  assert.ok(icons.icon("star"), "known icons still work");
});

test("setIcon replaces children and optionally appends text", () => {
  const { dom, icons } = loadIcons();
  const el = dom.window.document.createElement("button");
  el.textContent = "old";

  icons.setIcon(el, "check");
  assert.ok(el.querySelector("svg.i-check"));
  assert.equal(el.textContent, "", "text cleared when no text arg");

  icons.setIcon(el, "star", {}, "Label");
  assert.ok(el.querySelector("svg.i-star"));
  assert.equal(el.textContent, "Label", "text appended after icon");
});

test("icon() with label sets role=img and aria-label instead of aria-hidden", () => {
  const { icons } = loadIcons();

  const labelled = icons.icon("star", { label: "Favorite" });
  assert.equal(labelled.getAttribute("role"), "img");
  assert.equal(labelled.getAttribute("aria-label"), "Favorite");
  assert.equal(labelled.getAttribute("aria-hidden"), null);

  const unlabelled = icons.icon("star");
  assert.equal(unlabelled.getAttribute("aria-hidden"), "true");
  assert.equal(unlabelled.getAttribute("role"), null);
});

test("names exports all available icon names", () => {
  const { icons } = loadIcons();
  assert.ok(Array.isArray(icons.names));
  assert.ok(icons.names.length > 10, "has a reasonable number of icons");
  assert.ok(icons.names.includes("star"));
  assert.ok(icons.names.includes("trash"));
  assert.ok(icons.names.includes("search"));
});
