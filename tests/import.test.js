const test = require("node:test");
const assert = require("node:assert/strict");
const { loadImportPage } = require("./helpers/loaders");

function flush(dom) {
  return new Promise((resolve) => dom.window.setTimeout(resolve, 0));
}

function selectFile(dom, content, name = "lodvault-export.json") {
  const fileInput = dom.window.document.getElementById("file-input");
  const file = { name, text: async () => content };
  Object.defineProperty(fileInput, "files", { value: [file], configurable: true });
  fileInput.dispatchEvent(new dom.window.Event("change", { bubbles: true }));
}

function dropFile(dom, content, name = "lodvault-export.json") {
  const dropzone = dom.window.document.getElementById("dropzone");
  const file = { name, text: async () => content };
  const event = new dom.window.Event("drop", { bubbles: true, cancelable: true });
  Object.defineProperty(event, "dataTransfer", { value: { files: [file] } });
  dropzone.dispatchEvent(event);
}

const SAMPLE_PREVIEW = {
  exportedAt: "2026-07-01T10:00:00.000Z",
  entryCount: 2,
  skippedCount: 0,
  newIds: ["WORD2", "WORD3"],
  mergeIds: [],
  restoreIds: [],
  settings: { autoMode: true, syncLanguages: ["en", "fr", "de"] },
  hasFlashcardMeta: true,
  flashcardCount: 1
};

test("import tab shows a preview panel when a file is selected", async () => {
  const { dom } = await loadImportPage({
    storeOverrides: {
      async previewJsonImport() {
        return { ...SAMPLE_PREVIEW };
      }
    }
  });

  const preview = dom.window.document.getElementById("preview");
  const status = dom.window.document.getElementById("status");
  assert.equal(preview.classList.contains("is-visible"), false);

  selectFile(dom, "{}");
  await flush(dom);
  await flush(dom);

  assert.equal(preview.classList.contains("is-visible"), true);
  assert.match(dom.window.document.getElementById("preview-title").textContent, /Backup from/);
  assert.match(dom.window.document.getElementById("preview-summary").textContent, /2 valid words in this backup/);
  assert.match(dom.window.document.getElementById("preview-summary").textContent, /never removes words/i);

  const lines = Array.from(dom.window.document.getElementById("preview-details").querySelectorAll("li")).map((li) => li.textContent);
  assert.ok(lines.some((line) => line.includes("2 new words will be added")));
  assert.ok(lines.some((line) => line.includes("Will restore settings: auto mode on · sync languages: en, fr, de")));
  assert.ok(lines.some((line) => line.includes("Includes flashcard review progress (1 word)")));

  // Status is cleared once the preview renders.
  assert.equal(status.classList.contains("is-visible"), false);
});

test("import tab calls store.importJson only after confirm is clicked", async () => {
  const importCalls = [];
  const { dom } = await loadImportPage({
    storeOverrides: {
      async previewJsonImport() {
        return { ...SAMPLE_PREVIEW };
      },
      async importJson(text) {
        importCalls.push(text);
        return { imported: 2, total: 2, newCount: 2, mergeCount: 0, restoreCount: 0 };
      }
    }
  });

  selectFile(dom, '{"entries":[]}');
  await flush(dom);
  await flush(dom);

  // Selecting a file must never merge on its own.
  assert.equal(importCalls.length, 0);

  dom.window.document.getElementById("confirm-btn").click();
  await flush(dom);
  await flush(dom);

  assert.equal(importCalls.length, 1);
  assert.equal(importCalls[0], '{"entries":[]}');

  // After a successful merge the completed state replaces the preview actions.
  assert.equal(dom.window.document.getElementById("preview-title").textContent, "Import complete");
  assert.match(dom.window.document.getElementById("preview-summary").textContent, /Imported 2 words\./);
  assert.match(dom.window.document.getElementById("preview-summary").textContent, /Settings restored\./);
  assert.match(dom.window.document.getElementById("preview-summary").textContent, /Review progress merged\./);
  assert.equal(dom.window.document.getElementById("confirm-btn").classList.contains("is-hidden"), true);
  assert.equal(dom.window.document.getElementById("cancel-btn").classList.contains("is-hidden"), true);
  assert.equal(dom.window.document.getElementById("done-btn").classList.contains("is-visible"), true);
  assert.match(dom.window.document.getElementById("status").textContent, /Import complete/);
  assert.equal(dom.window.document.getElementById("status").classList.contains("is-ok"), true);
});

test("import tab hides the preview when cancel is clicked without merging", async () => {
  const importCalls = [];
  const { dom } = await loadImportPage({
    storeOverrides: {
      async previewJsonImport() {
        return { ...SAMPLE_PREVIEW };
      },
      async importJson() {
        importCalls.push(1);
        return { imported: 0, total: 0 };
      }
    }
  });

  selectFile(dom, "{}");
  await flush(dom);
  await flush(dom);

  const preview = dom.window.document.getElementById("preview");
  assert.equal(preview.classList.contains("is-visible"), true);

  dom.window.document.getElementById("cancel-btn").click();

  assert.equal(importCalls.length, 0);
  assert.equal(preview.classList.contains("is-visible"), false);
});

test("import tab shows an error status for an invalid backup file", async () => {
  const importCalls = [];
  const { dom } = await loadImportPage({
    storeOverrides: {
      async previewJsonImport() {
        throw new Error("This JSON file is not a LODVault export.");
      },
      async importJson() {
        importCalls.push(1);
        return { imported: 1, total: 2 };
      }
    }
  });

  selectFile(dom, "not json");
  await flush(dom);
  await flush(dom);

  const preview = dom.window.document.getElementById("preview");
  const status = dom.window.document.getElementById("status");

  assert.equal(importCalls.length, 0);
  assert.equal(preview.classList.contains("is-visible"), false);
  assert.equal(status.classList.contains("is-visible"), true);
  assert.equal(status.classList.contains("is-err"), true);
  assert.match(status.textContent, /not a LODVault export/);
});

test("import tab handles drag-and-drop of a backup file", async () => {
  const importCalls = [];
  const { dom } = await loadImportPage({
    storeOverrides: {
      async previewJsonImport() {
        return { ...SAMPLE_PREVIEW };
      },
      async importJson(text) {
        importCalls.push(text);
        return { imported: 2, total: 2 };
      }
    }
  });

  const dropzone = dom.window.document.getElementById("dropzone");

  // dragover adds the visual highlight class.
  const dragoverEvent = new dom.window.Event("dragover", { bubbles: true, cancelable: true });
  dropzone.dispatchEvent(dragoverEvent);
  assert.equal(dropzone.classList.contains("is-over"), true);

  // drop removes the highlight and processes the file.
  dropFile(dom, "{}");
  await flush(dom);
  await flush(dom);

  assert.equal(dropzone.classList.contains("is-over"), false);
  assert.equal(dom.window.document.getElementById("preview").classList.contains("is-visible"), true);
  assert.equal(importCalls.length, 0);

  dom.window.document.getElementById("confirm-btn").click();
  await flush(dom);
  await flush(dom);

  assert.equal(importCalls.length, 1);
});

test("import tab done button closes the current tab after a successful import", async () => {
  const { dom, removedTabIds } = await loadImportPage({
    storeOverrides: {
      async previewJsonImport() {
        return { ...SAMPLE_PREVIEW };
      },
      async importJson() {
        return { imported: 2, total: 2 };
      }
    }
  });

  selectFile(dom, "{}");
  await flush(dom);
  await flush(dom);

  dom.window.document.getElementById("confirm-btn").click();
  await flush(dom);
  await flush(dom);

  const doneBtn = dom.window.document.getElementById("done-btn");
  assert.equal(doneBtn.classList.contains("is-visible"), true);

  doneBtn.click();
  await flush(dom);
  await flush(dom);

  assert.deepEqual(removedTabIds, [42]);
});
