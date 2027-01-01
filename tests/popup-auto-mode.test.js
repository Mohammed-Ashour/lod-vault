const test = require("node:test");
const assert = require("node:assert/strict");

const { loadPopupScript } = require("./helpers/loaders");

test("auto-mode switch flips aria-checked and calls setAutoMode on click", async () => {
  const setAutoModeCalls = [];
  const { dom } = await loadPopupScript({
    autoMode: false,
    storeOverrides: {
      async setAutoMode(nextValue) {
        setAutoModeCalls.push(nextValue);
        return Boolean(nextValue);
      }
    }
  });

  const document = dom.window.document;
  const toggle = document.getElementById("toggle-auto-mode");
  assert.ok(toggle, "expected the auto-mode toggle");
  assert.equal(toggle.getAttribute("role"), "switch");
  assert.equal(toggle.getAttribute("aria-checked"), "false", "starts off");

  // Click turns it on.
  toggle.click();
  await new Promise((resolve) => dom.window.setTimeout(resolve, 0));
  await new Promise((resolve) => dom.window.setTimeout(resolve, 0));

  assert.deepEqual(setAutoModeCalls, [true], "setAutoMode called with true");
  assert.equal(toggle.getAttribute("aria-checked"), "true", "aria-checked flips to true");

  // Click again turns it off.
  toggle.click();
  await new Promise((resolve) => dom.window.setTimeout(resolve, 0));
  await new Promise((resolve) => dom.window.setTimeout(resolve, 0));

  assert.deepEqual(setAutoModeCalls, [true, false], "setAutoMode called with false");
  assert.equal(toggle.getAttribute("aria-checked"), "false", "aria-checked flips back to false");
});

test("auto-mode switch reflects the initial store state on load", async () => {
  const { dom } = await loadPopupScript({ autoMode: true });

  const toggle = dom.window.document.getElementById("toggle-auto-mode");
  assert.ok(toggle, "expected the auto-mode toggle");
  assert.equal(toggle.getAttribute("role"), "switch");
  assert.equal(toggle.getAttribute("aria-checked"), "true", "reflects stored on state");
  assert.equal(toggle.title, "Turn Auto mode off");
});

test("auto-mode switch is labelled and described for assistive tech", async () => {
  const { dom } = await loadPopupScript({ autoMode: false });

  const toggle = dom.window.document.getElementById("toggle-auto-mode");
  assert.ok(toggle, "expected the auto-mode toggle");
  assert.equal(toggle.getAttribute("aria-labelledby"), "auto-mode-title");
  assert.equal(toggle.getAttribute("aria-describedby"), "auto-mode-meta");
  assert.ok(dom.window.document.getElementById("auto-mode-title"), "labelling element exists");
  assert.ok(dom.window.document.getElementById("auto-mode-meta"), "describing element exists");
});
