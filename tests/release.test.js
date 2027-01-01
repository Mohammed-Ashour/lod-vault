const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const repoRoot = path.resolve(__dirname, "..");

function packagedScripts() {
  const script = fs.readFileSync(path.join(repoRoot, "scripts/build_release_zip.sh"), "utf8");
  return new Set([...script.matchAll(/scripts\/[\w.-]+\.js/g)].map((match) => match[0]));
}

test("the release zip packages every script the pages load", () => {
  const packaged = packagedScripts();
  const pages = fs.readdirSync(path.join(repoRoot, "pages")).filter((name) => name.endsWith(".html"));
  const missing = [];
  for (const page of pages) {
    const html = fs.readFileSync(path.join(repoRoot, "pages", page), "utf8");
    for (const match of html.matchAll(/<script src="\.\.\/(scripts\/[\w.-]+\.js)"/g)) {
      if (!packaged.has(match[1])) missing.push(`${page}: ${match[1]}`);
    }
  }
  assert.deepEqual(missing, []);
});

test("the release zip packages every script the manifest loads", () => {
  const packaged = packagedScripts();
  const manifest = JSON.parse(fs.readFileSync(path.join(repoRoot, "manifest.json"), "utf8"));
  const referenced = [];

  for (const contentScript of manifest.content_scripts || []) {
    referenced.push(...(contentScript.js || []));
  }
  if (manifest.background?.service_worker) {
    referenced.push(manifest.background.service_worker);
  }

  const missing = referenced.filter((script) => !packaged.has(script));
  assert.deepEqual(missing, []);
});

test("the release zip packages every script the background injects dynamically", () => {
  const packaged = packagedScripts();
  const impl = fs.readFileSync(path.join(repoRoot, "scripts/background-impl.js"), "utf8");
  const referenced = [...impl.matchAll(/"(scripts\/[\w.-]+\.js)"/g)].map((match) => match[1]);
  const missing = referenced.filter((script) => !packaged.has(script));
  assert.deepEqual(missing, []);
});
