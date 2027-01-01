const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync, execFile } = require("node:child_process");

const repoRoot = path.join(__dirname, "..");

// The module is ESM; import it dynamically.
let modulePromise = null;
function loadModule() {
  modulePromise ||= import(path.join(repoRoot, "scripts/build-inpage-tokens.mjs"));
  return modulePromise;
}

test("parseTokens extracts --name: value declarations in order, stripping comments", async () => {
  const { parseTokens } = await loadModule();

  const block = `
    /* a comment with --fake: value; inside */
    --color-bg: #0b1520;
    --color-fg: #e8eef4;
    /* another
       multi-line comment */
    --space-sm: 4px;
    --font-body: "Inter", sans-serif;
  `;

  const tokens = parseTokens(block);
  assert.deepEqual(tokens, [
    ["color-bg", "#0b1520"],
    ["color-fg", "#e8eef4"],
    ["space-sm", "4px"],
    ["font-body", '"Inter", sans-serif']
  ]);
});

test("parseTokens collapses internal whitespace in values", async () => {
  const { parseTokens } = await loadModule();

  const tokens = parseTokens(`--shadow: 0   2px   4px   rgb(0 0 0 / 0.5);`);
  assert.deepEqual(tokens, [["shadow", "0 2px 4px rgb(0 0 0 / 0.5)"]]);
});

test("parseTokens returns empty array for a block with no tokens", async () => {
  const { parseTokens } = await loadModule();
  assert.deepEqual(parseTokens("color: red; margin: 0;"), []);
  assert.deepEqual(parseTokens(""), []);
});

test("prefixValue rewrites var(--x) references to var(--lv-x)", async () => {
  const { prefixValue } = await loadModule();

  assert.equal(prefixValue("var(--color-bg)"), "var(--lv-color-bg)");
  assert.equal(prefixValue("1px solid var(--border-color)"), "1px solid var(--lv-border-color)");
  assert.equal(
    prefixValue("var(--space-sm) var(--space-md)"),
    "var(--lv-space-sm) var(--lv-space-md)"
  );
  // Values without var() are unchanged.
  assert.equal(prefixValue("#fff"), "#fff");
  assert.equal(prefixValue("12px"), "12px");
});

test("readTokenSets extracts dark (:root) and light (html.light) token sets", async () => {
  const { readTokenSets } = await loadModule();

  const source = `
:root {
  --bg: #000;
  --fg: #fff;
}
html.light {
  --bg: #fff;
  --fg: #000;
}
`;
  const { dark, light } = readTokenSets(source);
  assert.deepEqual(dark, [["bg", "#000"], ["fg", "#fff"]]);
  assert.deepEqual(light, [["bg", "#fff"], ["fg", "#000"]]);
});

test("readTokenSets throws when a block is missing", async () => {
  const { readTokenSets } = await loadModule();
  assert.throws(() => readTokenSets(":root { --bg: #000; }"), /missing html\.light block/);
  assert.throws(() => readTokenSets("html.light { --bg: #fff; }"), /missing :root block/);
});

test("buildInpageTokensCss scopes tokens under --lv- prefix on inpage roots", async () => {
  const { buildInpageTokensCss, INPAGE_ROOTS } = await loadModule();

  const source = `
:root {
  --bg: #000;
  --accent: var(--bg);
}
html.light {
  --bg: #fff;
  --accent: var(--bg);
}
`;
  const css = buildInpageTokensCss(source);

  // Every inpage root is listed as a selector.
  for (const root of INPAGE_ROOTS) {
    assert.ok(css.includes(root), `css includes ${root}`);
  }

  // Tokens are prefixed with --lv-.
  assert.ok(css.includes("--lv-bg: #000;"), "dark bg token prefixed");
  assert.ok(css.includes("--lv-bg: #fff;"), "light bg token prefixed");

  // var() references are also prefixed.
  assert.ok(css.includes("--lv-accent: var(--lv-bg);"), "var() reference prefixed");

  // data-lv-theme selectors are present for explicit theme overrides.
  assert.ok(css.includes('[data-lv-theme="light"]'), "forced-light selector present");
  assert.ok(css.includes(':not([data-lv-theme="dark"])'), "follow-system selector present");

  // color-scheme is set.
  assert.ok(css.includes("color-scheme: dark;"));
  assert.ok(css.includes("color-scheme: light;"));
});

test("--check mode exits 0 when the generated file is fresh", () => {
  // First ensure the file is up to date by running the build.
  execFileSync(process.execPath, [path.join(repoRoot, "scripts/build-inpage-tokens.mjs")], {
    cwd: repoRoot,
    stdio: "pipe"
  });

  // Now --check should pass.
  const result = execFileSync(
    process.execPath,
    [path.join(repoRoot, "scripts/build-inpage-tokens.mjs"), "--check"],
    { cwd: repoRoot, stdio: "pipe" }
  );
  assert.match(result.toString(), /up to date/);
});

test("--check mode exits 1 when the generated file is stale", () => {
  const target = path.join(repoRoot, "styles/inpage-tokens.css");
  const original = fs.readFileSync(target, "utf8");

  try {
    // Corrupt the file to make it stale.
    fs.writeFileSync(target, "/* stale */\n");

    let exitCode = 0;
    let stderr = "";
    try {
      execFileSync(
        process.execPath,
        [path.join(repoRoot, "scripts/build-inpage-tokens.mjs"), "--check"],
        { cwd: repoRoot, stdio: "pipe" }
      );
    } catch (error) {
      exitCode = error.status;
      stderr = error.stderr?.toString() || "";
    }

    assert.equal(exitCode, 1, "exits 1 when stale");
    assert.match(stderr, /stale/, "reports the file is stale");
  } finally {
    // Restore the original file.
    fs.writeFileSync(target, original);
  }
});

test("--check mode exits 1 when the generated file is missing", () => {
  const target = path.join(repoRoot, "styles/inpage-tokens.css");
  const original = fs.readFileSync(target, "utf8");

  try {
    fs.unlinkSync(target);

    let exitCode = 0;
    try {
      execFileSync(
        process.execPath,
        [path.join(repoRoot, "scripts/build-inpage-tokens.mjs"), "--check"],
        { cwd: repoRoot, stdio: "pipe" }
      );
    } catch (error) {
      exitCode = error.status;
    }

    assert.equal(exitCode, 1, "exits 1 when the file is missing");
  } finally {
    fs.writeFileSync(target, original);
  }
});

test("INPAGE_ROOTS lists the three injected root selectors", async () => {
  const { INPAGE_ROOTS } = await loadModule();
  assert.deepEqual(INPAGE_ROOTS, [
    "#lodvault-banner",
    "#lodvault-lens-overlay-root",
    "#lodvault-selection-trigger"
  ]);
});
