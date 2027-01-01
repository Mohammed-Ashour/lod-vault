const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { JSDOM } = require("jsdom");

const { loadSharedStore } = require("./helpers/loaders");

test("addToList is idempotent, atomic, and preserves existing memberships and notes", async () => {
  const { store } = loadSharedStore();
  const entry = { id: "HAUS1", word: "Haus", translations: { en: "house", nl: "huis" } };
  await Promise.all([store.addToList(entry, "study"), store.addToList(entry, "study")]);
  await store.saveNote("HAUS1", "Keep this note");
  await Promise.all([store.addToList(entry, "favorite"), store.addToList(entry, "favorite")]);
  const saved = await store.getEntry("HAUS1");
  assert.equal(saved.favorite, true);
  assert.equal(saved.study, true);
  assert.equal(saved.history, false);
  assert.equal(saved.visitCount, 0);
  assert.equal(saved.note, "Keep this note");
  assert.equal(saved.translations.nl, "huis");
  await assert.rejects(() => store.addToList(entry, "history"), /Unsupported list/);
});

test("getIdFromUrl extracts and decodes article ids", () => {
  const { store } = loadSharedStore();

  assert.equal(store.getIdFromUrl("https://lod.lu/artikel/HAUS1"), "HAUS1");
  assert.equal(store.getIdFromUrl("https://lod.lu/artikel/M%C3%84NNCHEN1?x=1#y"), "MÄNNCHEN1");
  assert.equal(store.getIdFromUrl("https://lod.lu/"), "");
});

test("setHtml replaces content with parsed markup", () => {
  const { store } = loadSharedStore();
  const dom = new JSDOM('<div id="target"><p>old</p></div>');
  const target = dom.window.document.getElementById("target");

  store.setHtml(target, "<p>one</p><p>two</p>");
  assert.equal(target.children.length, 2);
  assert.equal(target.querySelector("p").textContent, "one");

  store.setHtml(target, "");
  assert.equal(target.children.length, 0);

  // Script nodes are parsed like innerHTML would (and never executed in any
  // DOMParser output); execution cannot be asserted here because jsdom runs
  // with scripts disabled. The injection boundary is the escape-first
  // contract, enforced by the scan test below.
  store.setHtml(target, '<img src="x" onerror="window.__pwned = 1"><script>window.__pwned = 1</script>');
  assert.equal(target.querySelectorAll("script").length, 1);
});

test("no dynamic innerHTML assignments outside setHtml", () => {
  const scriptsDir = path.join(__dirname, "..", "scripts");
  const offenders = [];
  for (const name of fs.readdirSync(scriptsDir).filter((file) => file.endsWith(".js"))) {
    const lines = fs.readFileSync(path.join(scriptsDir, name), "utf8").split("\n");
    for (let index = 0; index < lines.length; index += 1) {
      const match = lines[index].match(/\.innerHTML\s*\+?=/);
      if (!match) continue;
      const rhs = lines[index].slice(match.index + match[0].length).trim();
      if (/^("|')/.test(rhs)) continue; // plain string literal: no interpolation
      if (/^`/.test(rhs)) {
        // template literal: dynamic if it interpolates ${...} before the closing backtick
        let body = rhs;
        let scan = index;
        while (scan + 1 < lines.length && body.indexOf("`", 1) === -1) {
          scan += 1;
          body += "\n" + lines[scan];
        }
        const close = body.indexOf("`", 1);
        if (close === -1 || body.slice(1, close).includes("${")) {
          offenders.push(`${name}:${index + 1}`);
        }
        continue;
      }
      offenders.push(`${name}:${index + 1}`);
    }
  }
  assert.deepEqual(offenders, [], "route dynamic markup through LodVaultStore.setHtml");
});

test("normalizeEntry trims values and derives id from the url", () => {
  const { store } = loadSharedStore();

  const entry = store.normalizeEntry({
    url: "https://lod.lu/artikel/HAUS1",
    word: "  Haus kopéiert  ",
    pos: "  noun ",
    note: "  my note  ",
    translations: {
      en: " house ",
      fr: "   ",
      de: "Haus"
    },
    favorite: 1,
    study: 0
  });

  assert.equal(entry.id, "HAUS1");
  assert.equal(entry.word, "Haus");
  assert.equal(entry.pos, "noun");
  assert.equal(entry.note, "my note");
  assert.deepEqual({ ...entry.translations }, { en: "house", de: "Haus" });
  assert.equal(entry.favorite, true);
  assert.equal(entry.study, false);
  assert.equal(entry.history, false);
});

test("normalizeEntry decodes dictionary entities and renderers keep decoded markup escaped", () => {
  const { store } = loadSharedStore();

  const entry = store.normalizeEntry({
    id: "TEST1",
    word: "W&amp;W",
    pos: "Substantiv,&#x20;Neutrum",
    inflection: "&#x3C;img src=x onerror=alert(1)&#x3E;",
    example: "D&#xEB;st &quot;Haus&quot;",
    translations: { en: "home &amp; house" }
  });

  assert.equal(entry.word, "W&W");
  assert.equal(entry.pos, "Substantiv, Neutrum");
  assert.equal(entry.inflection, "<img src=x onerror=alert(1)>");
  assert.equal(entry.example, 'Dëst "Haus"');
  assert.deepEqual({ ...entry.translations }, { en: "home & house" });

  const exportText = store.buildAnkiExport([entry]);
  assert.match(exportText, /W&amp;W/);
  assert.match(exportText, /&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.doesNotMatch(exportText, /<img src=x onerror=alert\(1\)>/);
});

test("settings default to auto mode off with default sync languages and can be updated", async () => {
  const { store, storageData } = loadSharedStore();

  assert.equal(await store.getAutoMode(), false);
  assert.deepEqual(Array.from(await store.getSyncLanguages()), ["en", "fr", "de"]);

  assert.equal(await store.setAutoMode(true), true);
  assert.deepEqual(Array.from(await store.setSyncLanguages(["pt", "nl", "pt", "en", "fr"])), ["pt", "nl", "en"]);

  assert.equal(await store.getAutoMode(), true);
  assert.deepEqual(Array.from(await store.getSyncLanguages()), ["pt", "nl", "en"]);
  assert.equal(storageData[store.SETTINGS_KEY].autoMode, true);
  assert.deepEqual(storageData[store.SETTINGS_KEY].syncLanguages, ["pt", "nl", "en"]);
});

test("setSyncLanguages keeps every locally saved translation", async () => {
  const { store, storageData } = loadSharedStore({
    ["lodVault.entries"]: {
      HAUS1: {
        id: "HAUS1",
        word: "Haus",
        url: "https://lod.lu/artikel/HAUS1",
        study: true,
        translations: {
          en: "house",
          fr: "maison",
          de: "Haus",
          pt: "casa"
        }
      }
    }
  });

  assert.deepEqual(Array.from(await store.setSyncLanguages(["en", "de"])), ["en", "de"]);
  assert.deepEqual(storageData[store.SETTINGS_KEY].syncLanguages, ["en", "de"]);
  assert.deepEqual(storageData[store.STORAGE_KEY].HAUS1.translations, {
    en: "house",
    fr: "maison",
    de: "Haus",
    pt: "casa"
  });
});

test("loading the vault does not strip translations outside the sync languages", async () => {
  const { store, storageData } = loadSharedStore({
    ["lodVault.entries"]: {
      HAUS1: {
        id: "HAUS1",
        word: "Haus",
        url: "https://lod.lu/artikel/HAUS1",
        study: true,
        translations: {
          en: "house",
          fr: "maison",
          pt: "casa"
        }
      }
    },
    ["lodVault.settings"]: {
      syncLanguages: ["en"]
    }
  });

  const entries = await store.getEntries();
  assert.deepEqual({ ...entries[0].translations }, { en: "house", fr: "maison", pt: "casa" });
  assert.deepEqual(storageData[store.STORAGE_KEY].HAUS1.translations, {
    en: "house",
    fr: "maison",
    pt: "casa"
  });
});

test("setAutoMode updates cached settings immediately even when storage change events are delayed", async () => {
  const { store, flushStorageEvents } = loadSharedStore({}, { asyncStorageEvents: true });

  assert.equal((await store.getSettings()).autoMode, false);
  await store.setAutoMode(true);
  assert.equal((await store.getSettings()).autoMode, true);

  await flushStorageEvents();
  assert.equal((await store.getSettings()).autoMode, true);
});

test("setSyncLanguages updates cached settings immediately even when storage change events are delayed", async () => {
  const { store, flushStorageEvents } = loadSharedStore({}, { asyncStorageEvents: true });

  assert.deepEqual(Array.from((await store.getSettings()).syncLanguages), ["en", "fr", "de"]);
  await store.setSyncLanguages(["pt", "nl"]);
  assert.deepEqual(Array.from((await store.getSettings()).syncLanguages), ["pt", "nl"]);

  await flushStorageEvents();
  assert.deepEqual(Array.from((await store.getSettings()).syncLanguages), ["pt", "nl"]);
});

test("markSyncVerified persists an ISO timestamp without changing sync settings", async () => {
  const { store, storageData } = loadSharedStore();

  const timestamp = await store.markSyncVerified("2026-07-30T12:34:56.000Z");

  assert.equal(timestamp, "2026-07-30T12:34:56.000Z");
  assert.equal((await store.getSettings()).lastVerifiedSyncAt, timestamp);
  assert.equal(storageData[store.SETTINGS_KEY].lastVerifiedSyncAt, timestamp);
  assert.deepEqual(Array.from((await store.getSettings()).syncLanguages), ["en", "fr", "de"]);
});

test("importJson updates cached settings immediately even when storage change events are delayed", async () => {
  const { store, flushStorageEvents } = loadSharedStore({}, { asyncStorageEvents: true });

  await store.getSettings();
  await store.importJson(JSON.stringify({
    app: "lodvault",
    version: 2,
    settings: {
      autoMode: true,
      syncLanguages: ["nl"],
      sentenceMaxWords: 30
    },
    entries: []
  }));

  const immediateSettings = await store.getSettings();
  assert.equal(immediateSettings.autoMode, true);
  assert.deepEqual(Array.from(immediateSettings.syncLanguages), ["nl"]);

  await flushStorageEvents();
  const settledSettings = await store.getSettings();
  assert.equal(settledSettings.autoMode, true);
  assert.deepEqual(Array.from(settledSettings.syncLanguages), ["nl"]);
});

test("portable backup metadata records the last JSON backup time and entry count", async () => {
  const { store, storageData } = loadSharedStore();

  const initialMeta = await store.getPortableBackupMeta();
  assert.equal(initialMeta.lastExportedAt, "");
  assert.equal(initialMeta.entryCount, 0);

  const recorded = await store.markPortableBackupExported({ entryCount: 7, reviewCount: 42 });

  assert.equal(recorded.entryCount, 7);
  assert.equal(recorded.reviewCount, 42);
  assert.match(recorded.lastExportedAt, /^\d{4}-\d{2}-\d{2}T/);

  const persistedMeta = await store.getPortableBackupMeta();
  assert.equal(persistedMeta.lastExportedAt, recorded.lastExportedAt);
  assert.equal(persistedMeta.entryCount, recorded.entryCount);
  assert.equal(persistedMeta.reviewCount, recorded.reviewCount);
  assert.equal(storageData[store.PORTABLE_BACKUP_KEY].lastExportedAt, recorded.lastExportedAt);
  assert.equal(storageData[store.PORTABLE_BACKUP_KEY].reviewCount, 42);
  assert.equal(storageData[store.PORTABLE_BACKUP_KEY].entryCount, recorded.entryCount);
});

test("toggleList saves a new entry and removes it when the last active list is toggled off", async () => {
  const { store, storageData } = loadSharedStore({
    ["lodVault.settings"]: {
      syncLanguages: ["en", "de"]
    }
  });
  const entry = {
    id: "HAUS1",
    word: "Haus",
    url: "https://lod.lu/artikel/HAUS1",
    translations: { en: "house", fr: "maison", pt: "casa", de: "Haus" }
  };

  const saved = await store.toggleList(entry, "favorite");
  assert.equal(saved.favorite, true);
  assert.equal(saved.study, false);
  assert.equal(storageData[store.STORAGE_KEY].HAUS1.word, "Haus");
  assert.deepEqual(storageData[store.STORAGE_KEY].HAUS1.translations, { en: "house", fr: "maison", pt: "casa", de: "Haus" });

  const removed = await store.toggleList(entry, "favorite");
  assert.equal(removed, null);
  assert.deepEqual(storageData[store.STORAGE_KEY], {});
});

test("toggleList preserves existing list membership when adding another list", async () => {
  const { store, storageData } = loadSharedStore({
    ["lodVault.entries"]: {
      HAUS1: {
        id: "HAUS1",
        word: "Haus",
        url: "https://lod.lu/artikel/HAUS1",
        favorite: true,
        study: false,
        note: "old"
      }
    }
  });

  const updated = await store.toggleList({
    id: "HAUS1",
    word: "Haus",
    url: "https://lod.lu/artikel/HAUS1",
    translations: { en: "house" }
  }, "study");

  assert.equal(updated.favorite, true);
  assert.equal(updated.study, true);
  assert.equal(updated.note, "old");
  assert.equal(storageData[store.STORAGE_KEY].HAUS1.study, true);
});

test("recordAutoVisit adds the word to study and history and increments visits", async () => {
  const { store, storageData } = loadSharedStore();

  const first = await store.recordAutoVisit({
    id: "HAUS1",
    word: "Haus",
    url: "https://lod.lu/artikel/HAUS1",
    translations: { en: "house" }
  });

  const second = await store.recordAutoVisit({
    id: "HAUS1",
    word: "Haus",
    url: "https://lod.lu/artikel/HAUS1"
  });

  assert.equal(first.study, true);
  assert.equal(first.history, true);
  assert.equal(second.visitCount, 2);
  assert.equal(storageData[store.STORAGE_KEY].HAUS1.history, true);
  assert.equal(storageData[store.STORAGE_KEY].HAUS1.study, true);
});

test("toggleList keeps history entries when study is turned off", async () => {
  const { store, storageData } = loadSharedStore({
    ["lodVault.entries"]: {
      HAUS1: {
        id: "HAUS1",
        word: "Haus",
        url: "https://lod.lu/artikel/HAUS1",
        study: true,
        history: true,
        visitCount: 3,
        lastVisitedAt: "2025-01-03T00:00:00.000Z"
      }
    }
  });

  const updated = await store.toggleList({
    id: "HAUS1",
    word: "Haus",
    url: "https://lod.lu/artikel/HAUS1"
  }, "study");

  assert.equal(updated.study, false);
  assert.equal(updated.history, true);
  assert.equal(updated.visitCount, 3);
  assert.equal(storageData[store.STORAGE_KEY].HAUS1.history, true);
});

test("importBrowserHistory adds only missing words from lod article history", async () => {
  const { store, storageData, chrome } = loadSharedStore({
    ["lodVault.entries"]: {
      HAUS1: {
        id: "HAUS1",
        word: "Haus",
        url: "https://lod.lu/artikel/HAUS1",
        favorite: true
      }
    }
  });

  chrome.history = {
    async search() {
      return [
        {
          url: "https://lod.lu/artikel/HAUS1",
          title: "Haus - LOD",
          visitCount: 10,
          lastVisitTime: Date.parse("2025-04-01T09:00:00.000Z")
        },
        {
          url: "https://www.lod.lu/artikel/BEEM1",
          title: "Beem - LOD",
          visitCount: 3,
          lastVisitTime: Date.parse("2025-04-02T09:00:00.000Z")
        },
        {
          url: "https://example.com/not-lod",
          title: "Ignore me"
        },
        {
          url: "https://lod.lu/artikel/M%C3%84NNCHEN1",
          title: "",
          visitCount: 0,
          lastVisitTime: Date.parse("2025-04-03T09:00:00.000Z")
        }
      ];
    }
  };

  const result = await store.importBrowserHistory({ maxResults: 200 });

  assert.equal(result.imported, 2);
  assert.equal(result.scanned, 4);
  assert.equal(result.skippedExisting, 1);
  assert.equal(result.ignored, 1);
  assert.equal(result.total, 3);

  assert.equal(storageData[store.STORAGE_KEY].HAUS1.favorite, true);
  assert.equal(storageData[store.STORAGE_KEY].BEEM1.study, true);
  assert.equal(storageData[store.STORAGE_KEY].BEEM1.history, true);
  assert.equal(storageData[store.STORAGE_KEY].BEEM1.visitCount, 3);
  assert.equal(storageData[store.STORAGE_KEY]["MÄNNCHEN1"].word, "MÄNNCHEN");
  assert.equal(storageData[store.STORAGE_KEY]["MÄNNCHEN1"].visitCount, 1);
});

test("importBrowserHistory can re-import entries that were manually deleted", async () => {
  const { store, storageData, chrome } = loadSharedStore({
    local: {
      "lodVault.deleted": {
        BEEM1: "2025-04-05T09:00:00.000Z"
      }
    }
  });

  chrome.history = {
    async search() {
      return [
        {
          url: "https://lod.lu/artikel/BEEM1",
          title: "Beem - LOD",
          visitCount: 2,
          lastVisitTime: Date.parse("2025-04-06T09:00:00.000Z")
        }
      ];
    }
  };

  const result = await store.importBrowserHistory({ maxResults: 20 });

  assert.equal(result.imported, 1);
  assert.equal(result.skippedExisting, 0);
  assert.equal(storageData[store.STORAGE_KEY].BEEM1.word, "Beem");
  assert.equal(storageData[store.STORAGE_KEY].BEEM1.history, true);
  assert.equal(storageData[store.DELETED_KEY], undefined);
});

const BEEM_API_ENTRY = {
  lod_id: "BEEM1",
  lemma: "Beem",
  partOfSpeechLabel: "Substantiv",
  microStructures: [{
    grammaticalUnits: [{
      meanings: [{
        targetLanguages: {
          en: { parts: [{ type: "translation", content: "tree" }] },
          fr: { parts: [{ type: "translation", content: "arbre" }] }
        }
      }]
    }]
  }]
};

test("importBrowserHistory queues safe hydration and records visible progress", async () => {
  const { store, storageData, chrome, context } = loadSharedStore();

  chrome.history = {
    async search() {
      return [
        {
          url: "https://lod.lu/artikel/BEEM1",
          title: "Beem - LOD",
          visitCount: 2,
          lastVisitTime: Date.parse("2025-04-02T09:00:00.000Z")
        }
      ];
    }
  };

  const requestedUrls = [];
  context.fetch = async (url) => {
    requestedUrls.push(String(url));
    return { ok: true, async json() { return { entry: BEEM_API_ENTRY }; } };
  };

  const result = await store.importBrowserHistory({ maxResults: 20 });
  assert.equal(result.imported, 1);
  assert.ok(result.hydrationQueued >= 1);

  await store.resumeHistoryImportHydration();

  assert.deepEqual(requestedUrls, ["https://lod.lu/api/lb/entry/BEEM1"]);
  assert.equal(storageData[store.STORAGE_KEY].BEEM1.word, "Beem");
  assert.deepEqual(storageData[store.STORAGE_KEY].BEEM1.translations, {
    en: "tree",
    fr: "arbre"
  });
  assert.equal(storageData[store.STORAGE_KEY].BEEM1.pos, "Substantiv");

  const importState = await store.getHistoryImportState();
  assert.equal(importState.hydrated, 1);
  assert.equal(importState.failed, 0);
  assert.equal(importState.queue.length, 0);
  assert.equal(importState.status, "complete");
});

test("getEntries migrates legacy storage automatically", async () => {
  const { store, storageData } = loadSharedStore({
    ["lodWrapper.entries"]: {
      HAUS1: {
        id: "HAUS1",
        word: "Haus",
        url: "https://lod.lu/artikel/HAUS1",
        favorite: true,
        createdAt: "2025-01-01T00:00:00.000Z"
      }
    }
  });

  const entries = await store.getEntries();

  assert.equal(entries.length, 1);
  assert.equal(entries[0].id, "HAUS1");
  assert.ok(storageData[store.STORAGE_KEY]);
  assert.equal("lodWrapper.entries" in storageData, false);
});

test("getEntries merges legacy storage into the current key before removing it", async () => {
  const { store, storageData } = loadSharedStore({
    ["lodVault.entries"]: {},
    ["lodWrapper.entries"]: {
      HAUS1: {
        id: "HAUS1",
        word: "Haus",
        url: "https://lod.lu/artikel/HAUS1",
        favorite: true
      }
    }
  });

  const entries = await store.getEntries();

  assert.equal(entries.length, 1);
  assert.equal(entries[0].id, "HAUS1");
  assert.equal(storageData[store.STORAGE_KEY].HAUS1.word, "Haus");
  assert.equal("lodWrapper.entries" in storageData, false);
});

test("getEntries recovers legacy entries with no list flags and persists them", async () => {
  const { store, storageData } = loadSharedStore({
    ["lodVault.entries"]: {
      HAUS1: {
        id: "HAUS1",
        word: "Haus",
        url: "https://lod.lu/artikel/HAUS1",
        visitCount: 2,
        lastVisitedAt: "2025-01-03T00:00:00.000Z"
      },
      BEEM1: {
        id: "BEEM1",
        word: "Beem",
        url: "https://lod.lu/artikel/BEEM1",
        saved: true
      }
    }
  });

  const entries = await store.getEntries();

  assert.equal(entries.length, 2);
  assert.equal(entries.find((entry) => entry.id === "HAUS1").study, true);
  assert.equal(entries.find((entry) => entry.id === "HAUS1").history, true);
  assert.equal(entries.find((entry) => entry.id === "HAUS1").visitCount, 2);
  assert.equal(entries.find((entry) => entry.id === "BEEM1").study, true);
  assert.equal(storageData[store.STORAGE_KEY].HAUS1.study, true);
  assert.equal(storageData[store.STORAGE_KEY].HAUS1.history, true);
  assert.equal(storageData[store.STORAGE_KEY].BEEM1.study, true);
});

test("saveNote updates the note and removeEntry deletes the item", async () => {
  const { store, storageData } = loadSharedStore({
    ["lodVault.entries"]: {
      HAUS1: {
        id: "HAUS1",
        word: "Haus",
        url: "https://lod.lu/artikel/HAUS1",
        favorite: true
      }
    }
  });

  const updated = await store.saveNote("HAUS1", "  remember this  ");
  assert.equal(updated.note, "remember this");
  assert.equal(storageData[store.STORAGE_KEY].HAUS1.note, "remember this");

  await store.removeEntry("HAUS1");
  assert.deepEqual(storageData[store.STORAGE_KEY], {});
});

test("restoreEntry restores a deleted entry and clears its sync tombstone", async () => {
  const entry = {
    id: "HAUS1",
    word: "Haus",
    url: "https://lod.lu/artikel/HAUS1",
    favorite: true,
    study: true,
    note: "keep this note",
    translations: { en: "house" },
    createdAt: "2025-01-01T00:00:00.000Z",
    updatedAt: "2025-01-02T00:00:00.000Z"
  };
  const flashcardMeta = {
    HAUS1: { totalReviews: 3, reviews: [{ date: "2025-01-02T00:00:00.000Z", rating: 2, direction: "fwd" }] }
  };
  const { store, storageData } = loadSharedStore({
    ["lodVault.entries"]: { HAUS1: entry },
    ["lodVault.flashcardMeta"]: flashcardMeta
  });

  await store.removeEntry("HAUS1");
  assert.ok(storageData[store.DELETED_KEY].HAUS1);

  const restored = await store.restoreEntry(entry);

  assert.equal(restored.note, "keep this note");
  assert.equal(restored.favorite, true);
  assert.equal(restored.study, true);
  assert.deepEqual(storageData[store.STORAGE_KEY].HAUS1.translations, { en: "house" });
  assert.equal(storageData["lodVault.flashcardMeta"].HAUS1.totalReviews, 3);
  assert.equal(storageData[store.DELETED_KEY], undefined);
  assert.ok(Date.parse(restored.updatedAt) >= Date.parse(entry.updatedAt));
});

test("removeFromHistory clears history and deletes orphaned history-only entries", async () => {
  const { store, storageData } = loadSharedStore({
    ["lodVault.entries"]: {
      HAUS1: {
        id: "HAUS1",
        word: "Haus",
        url: "https://lod.lu/artikel/HAUS1",
        history: true,
        visitCount: 2,
        lastVisitedAt: "2025-01-01T00:00:00.000Z"
      },
      BEEM1: {
        id: "BEEM1",
        word: "Beem",
        url: "https://lod.lu/artikel/BEEM1",
        study: true,
        history: true,
        visitCount: 1
      }
    }
  });

  const deleted = await store.removeFromHistory("HAUS1");
  const kept = await store.removeFromHistory("BEEM1");

  assert.equal(deleted, null);
  assert.equal(storageData[store.STORAGE_KEY].HAUS1, undefined);
  assert.equal(kept.history, false);
  assert.equal(kept.study, true);
  assert.equal(storageData[store.STORAGE_KEY].BEEM1.history, false);
});

test("refreshEntryData enriches an existing saved entry without changing its list membership", async () => {
  const { store, storageData } = loadSharedStore({
    ["lodVault.entries"]: {
      HAUS1: {
        id: "HAUS1",
        word: "Haus",
        url: "https://lod.lu/artikel/HAUS1",
        study: true,
        history: true,
        visitCount: 2,
        lastVisitedAt: "2025-01-01T00:00:00.000Z",
        createdAt: "2025-01-01T00:00:00.000Z",
        updatedAt: "2025-01-01T00:00:00.000Z"
      }
    },
    ["lodVault.settings"]: {
      syncLanguages: ["en"]
    }
  });

  const refreshed = await store.refreshEntryData({
    id: "HAUS1",
    word: "Haus",
    url: "https://lod.lu/artikel/HAUS1",
    pos: "noun",
    translations: { en: "house", fr: "maison" },
    example: "Dëst ass en Haus."
  });

  assert.equal(refreshed.study, true);
  assert.equal(refreshed.history, true);
  assert.equal(refreshed.visitCount, 2);
  assert.equal(refreshed.pos, "noun");
  assert.deepEqual(storageData[store.STORAGE_KEY].HAUS1.translations, { en: "house", fr: "maison" });
  assert.equal(storageData[store.STORAGE_KEY].HAUS1.example, "Dëst ass en Haus.");
});

test("importJson merges flags, keeps valid entries only, prefers the imported note, and restores supported settings", async () => {
  const { store, storageData } = loadSharedStore({
    ["lodVault.entries"]: {
      HAUS1: {
        id: "HAUS1",
        word: "Haus",
        url: "https://lod.lu/artikel/HAUS1",
        favorite: true,
        study: false,
        note: "old note"
      }
    },
    ["lodVault.settings"]: {
      autoMode: false
    }
  });

  const result = await store.importJson(JSON.stringify({
    app: "lodvault",
    version: 2,
    settings: {
      autoMode: true
    },
    entries: [
      {
        id: "HAUS1",
        word: "Haus",
        url: "https://lod.lu/artikel/HAUS1",
        study: true,
        note: "new note"
      },
      {
        id: "BEEM1",
        word: "Beem",
        url: "https://lod.lu/artikel/BEEM1",
        favorite: true,
        translations: { en: "tree" }
      },
      {
        id: "INVALID1",
        word: "Ignored",
        url: "https://lod.lu/artikel/INVALID1",
        favorite: false,
        study: false
      },
      {
        id: "GANG1",
        word: "Gang",
        url: "https://lod.lu/artikel/GANG1",
        history: true,
        visitCount: 4
      },
      {
        id: "",
        word: "No id",
        favorite: true
      }
    ]
  }));

  assert.deepEqual({ ...result }, { imported: 3, total: 3, newCount: 2, mergeCount: 1, restoreCount: 0 });
  assert.equal(storageData[store.STORAGE_KEY].HAUS1.favorite, true);
  assert.equal(storageData[store.STORAGE_KEY].HAUS1.study, true);
  assert.equal(storageData[store.STORAGE_KEY].HAUS1.note, "new note");
  assert.equal(storageData[store.STORAGE_KEY].BEEM1.word, "Beem");
  assert.deepEqual(storageData[store.STORAGE_KEY].BEEM1.translations, { en: "tree" });
  assert.equal(storageData[store.STORAGE_KEY].GANG1.history, true);
  assert.equal(storageData[store.STORAGE_KEY].GANG1.visitCount, 4);
  assert.equal(storageData[store.STORAGE_KEY].INVALID1, undefined);
  assert.equal(storageData[store.SETTINGS_KEY].autoMode, true);
  assert.deepEqual(storageData[store.SETTINGS_KEY].syncLanguages, ["en", "fr", "de"]);
});

test("buildJsonExport uses the lodvault app identifier and includes normalized settings", () => {
  const { store } = loadSharedStore();

  const json = store.buildJsonExport([
    {
      id: "HAUS1",
      word: "Haus",
      url: "https://lod.lu/artikel/HAUS1",
      favorite: true
    }
  ], {
    settings: {
      autoMode: 1
    }
  });

  const parsed = JSON.parse(json);
  assert.equal(parsed.app, "lodvault");
  assert.equal(parsed.version, store.EXPORT_VERSION);
  assert.deepEqual(parsed.settings, { autoMode: true, syncLanguages: ["en", "fr", "de"] });
  assert.equal(parsed.entries[0].id, "HAUS1");
});

test("buildJsonExport includes normalized flashcard metadata", () => {
  const { store } = loadSharedStore();

  const json = store.buildJsonExport(
    [
      {
        id: "HAUS1",
        word: "Haus",
        url: "https://lod.lu/artikel/HAUS1",
        favorite: true
      }
    ],
    {
      flashcardMeta: {
        HAUS1: {
          reviews: [{ date: "2026-07-01T10:00:00.000Z", rating: 3, direction: "rev" }],
          totalReviews: 5,
          hardCount: 1,
          goodCount: 2,
          easyCount: 2,
          lastReviewedAt: "2026-07-01T10:00:00.000Z",
          dueAt: "2026-07-09T10:00:00.000Z",
          interval: 8
        },
        "": { totalReviews: 99 },
        BROKEN1: "not-an-object"
      }
    }
  );

  const parsed = JSON.parse(json);
  assert.equal(parsed.flashcardMeta.HAUS1.totalReviews, 5);
  assert.equal(parsed.flashcardMeta.HAUS1.interval, 8);
  assert.equal(parsed.flashcardMeta.HAUS1.reviews[0].direction, "rev");
  assert.equal(parsed.flashcardMeta[""], undefined);
  assert.equal(parsed.flashcardMeta.BROKEN1, undefined);
});

test("importJson merges flashcard metadata, keeping the stronger review record per word", async () => {
  const { store, storageData } = loadSharedStore({
    ["lodVault.flashcardMeta"]: {
      HAUS1: {
        reviews: [{ date: "2026-06-01T10:00:00.000Z", rating: 2, direction: "fwd" }],
        totalReviews: 3,
        hardCount: 0,
        goodCount: 3,
        easyCount: 0,
        lastReviewedAt: "2026-06-01T10:00:00.000Z",
        dueAt: "2026-06-03T10:00:00.000Z",
        interval: 2
      },
      KEEP1: {
        reviews: [],
        totalReviews: 7,
        hardCount: 1,
        goodCount: 3,
        easyCount: 3,
        lastReviewedAt: "2026-06-20T10:00:00.000Z",
        dueAt: "2026-07-20T10:00:00.000Z",
        interval: 30
      },
      TIE1: {
        reviews: [],
        totalReviews: 4,
        hardCount: 0,
        goodCount: 4,
        easyCount: 0,
        lastReviewedAt: "2026-06-15T10:00:00.000Z",
        dueAt: "2026-06-19T10:00:00.000Z",
        interval: 4
      }
    }
  });

  await store.importJson(JSON.stringify({
    app: "lodvault",
    version: 2,
    entries: [],
    flashcardMeta: {
      HAUS1: {
        reviews: [],
        totalReviews: 9,
        hardCount: 2,
        goodCount: 4,
        easyCount: 3,
        lastReviewedAt: "2026-07-01T10:00:00.000Z",
        dueAt: "2026-07-15T10:00:00.000Z",
        interval: 14
      },
      KEEP1: {
        reviews: [],
        totalReviews: 2,
        hardCount: 0,
        goodCount: 2,
        easyCount: 0,
        lastReviewedAt: "2026-07-02T10:00:00.000Z",
        dueAt: "2026-07-04T10:00:00.000Z",
        interval: 2
      },
      TIE1: {
        reviews: [],
        totalReviews: 4,
        hardCount: 4,
        goodCount: 0,
        easyCount: 0,
        lastReviewedAt: "2026-06-10T10:00:00.000Z",
        dueAt: "2026-06-11T10:00:00.000Z",
        interval: 1
      },
      NEW1: {
        reviews: [{ date: "2026-07-03T10:00:00.000Z", rating: 3, direction: "fwd" }],
        totalReviews: 1,
        hardCount: 0,
        goodCount: 0,
        easyCount: 1,
        lastReviewedAt: "2026-07-03T10:00:00.000Z",
        dueAt: "2026-07-05T10:00:00.000Z",
        interval: 2
      }
    }
  }));

  const meta = storageData["lodVault.flashcardMeta"];
  // Incoming record has more reviews, so it wins.
  assert.equal(meta.HAUS1.totalReviews, 9);
  assert.equal(meta.HAUS1.interval, 14);
  // Existing record has more reviews, so it is kept even though the import is newer.
  assert.equal(meta.KEEP1.totalReviews, 7);
  assert.equal(meta.KEEP1.lastReviewedAt, "2026-06-20T10:00:00.000Z");
  // Equal review counts fall back to the later lastReviewedAt (the existing record here).
  assert.equal(meta.TIE1.lastReviewedAt, "2026-06-15T10:00:00.000Z");
  assert.equal(meta.TIE1.interval, 4);
  // Metadata for words that are not stored yet is imported as well.
  assert.equal(meta.NEW1.totalReviews, 1);
});

test("importJson without flashcard metadata keeps existing review progress untouched", async () => {
  const existingMeta = {
    HAUS1: {
      reviews: [],
      totalReviews: 5,
      hardCount: 1,
      goodCount: 2,
      easyCount: 2,
      lastReviewedAt: "2026-06-01T10:00:00.000Z",
      dueAt: "2026-06-05T10:00:00.000Z",
      interval: 4
    }
  };
  const { store, storageData } = loadSharedStore({
    ["lodVault.flashcardMeta"]: existingMeta
  });

  await store.importJson(JSON.stringify({
    app: "lodvault",
    version: 2,
    entries: [
      {
        id: "HAUS1",
        word: "Haus",
        url: "https://lod.lu/artikel/HAUS1",
        favorite: true
      }
    ]
  }));

  assert.deepEqual(storageData["lodVault.flashcardMeta"], existingMeta);
});

test("importJson rejects exports from other apps", async () => {
  const { store } = loadSharedStore();

  await assert.rejects(
    () => store.importJson(JSON.stringify({ app: "someone-else", version: 2, entries: [] })),
    /not a LODVault export/
  );
});

test("previewJsonImport reports what a restore would change without writing", async () => {
  const { store, storageData } = loadSharedStore({
    ["lodVault.entries"]: {
      HAUS1: {
        id: "HAUS1",
        word: "Haus",
        url: "https://lod.lu/artikel/HAUS1",
        favorite: true
      }
    },
    ["lodVault.deleted"]: {
      GONE1: "2026-01-01T00:00:00.000Z"
    }
  });

  const before = JSON.stringify(storageData);

  const preview = JSON.parse(JSON.stringify(await store.previewJsonImport(JSON.stringify({
    app: "lodvault",
    version: 2,
    exportedAt: "2026-07-01T10:00:00.000Z",
    settings: { autoMode: true, syncLanguages: ["en", "fr"] },
    entries: [
      { id: "HAUS1", word: "Haus", url: "https://lod.lu/artikel/HAUS1", note: "merge me", study: true },
      { id: "BEEM1", word: "Beem", url: "https://lod.lu/artikel/BEEM1", study: true },
      { id: "GONE1", word: "Gone", url: "https://lod.lu/artikel/GONE1", favorite: true },
      { id: "", word: "No id", favorite: true },
      { id: "NEUT1", word: "Neut", url: "https://lod.lu/artikel/NEUT1", favorite: false, study: false }
    ],
    flashcardMeta: {
      HAUS1: { totalReviews: 3, reviews: [], lastReviewedAt: "2026-07-01T10:00:00.000Z" }
    }
  }))));

  assert.equal(preview.exportedAt, "2026-07-01T10:00:00.000Z");
  assert.deepEqual(preview.newIds, ["BEEM1"]);
  assert.deepEqual(preview.mergeIds, ["HAUS1"]);
  assert.deepEqual(preview.restoreIds, ["GONE1"]);
  assert.equal(preview.entryCount, 3);
  assert.equal(preview.skippedCount, 2);
  assert.deepEqual(preview.settings, { autoMode: true, syncLanguages: ["en", "fr"] });
  assert.equal(preview.hasFlashcardMeta, true);
  assert.equal(preview.flashcardCount, 1);
  assert.equal(JSON.stringify(storageData), before, "preview must not write to storage");
});

test("previewJsonImport reports absent settings and flashcard progress", async () => {
  const { store } = loadSharedStore();

  const preview = JSON.parse(JSON.stringify(await store.previewJsonImport(JSON.stringify({
    app: "lodvault",
    version: 2,
    entries: [
      { id: "HAUS1", word: "Haus", url: "https://lod.lu/artikel/HAUS1", study: true }
    ]
  }))));

  assert.equal(preview.exportedAt, "");
  assert.equal(preview.settings, null);
  assert.equal(preview.hasFlashcardMeta, false);
  assert.equal(preview.flashcardCount, 0);
  assert.deepEqual(preview.newIds, ["HAUS1"]);
  assert.equal(preview.mergeIds.length, 0);
  assert.equal(preview.restoreIds.length, 0);
  assert.equal(preview.skippedCount, 0);
});

test("previewJsonImport rejects foreign or invalid files without touching the vault", async () => {
  const { store, storageData } = loadSharedStore();
  const before = JSON.stringify(storageData);

  await assert.rejects(() => store.previewJsonImport("not json"));
  await assert.rejects(
    () => store.previewJsonImport(JSON.stringify({ app: "someone-else", version: 2, entries: [] })),
    /not a LODVault export/
  );
  await assert.rejects(
    () => store.previewJsonImport(JSON.stringify({ app: "lodvault", version: 99, entries: [] })),
    /Unsupported LODVault export version/
  );
  await assert.rejects(
    () => store.previewJsonImport(JSON.stringify({})),
    /Invalid JSON import format/
  );
  await assert.rejects(
    () => store.previewJsonImport(JSON.stringify({ app: "lodvault", version: 2 })),
    /Invalid JSON import format/
  );
  await assert.rejects(
    () => store.importJson(JSON.stringify({})),
    /Invalid JSON import format/
  );

  assert.equal(JSON.stringify(storageData), before);
});

test("previewJsonImport simulates import order for duplicate ids", async () => {
  const { store } = loadSharedStore();

  const preview = JSON.parse(JSON.stringify(await store.previewJsonImport(JSON.stringify({
    app: "lodvault",
    version: 2,
    entries: [
      { id: "BEEM1", word: "Beem", url: "https://lod.lu/artikel/BEEM1", study: true },
      { id: "BEEM1", word: "Beem", url: "https://lod.lu/artikel/BEEM1", study: true }
    ]
  }))));

  assert.deepEqual(preview.newIds, ["BEEM1"]);
  assert.deepEqual(preview.mergeIds, ["BEEM1"]);
  assert.equal(preview.entryCount, 2);
  assert.equal(preview.skippedCount, 0);
});

test("previewJsonImport does not migrate legacy storage", async () => {
  const { store, storageData } = loadSharedStore({
    ["lodWrapper.entries"]: {
      HAUS1: {
        id: "HAUS1",
        word: "Haus",
        url: "https://lod.lu/artikel/HAUS1",
        favorite: true
      }
    }
  });

  const before = JSON.stringify(storageData);
  const preview = JSON.parse(JSON.stringify(await store.previewJsonImport(JSON.stringify({
    app: "lodvault",
    version: 2,
    entries: [
      { id: "HAUS1", word: "Haus", url: "https://lod.lu/artikel/HAUS1", favorite: true },
      { id: "BEEM1", word: "Beem", url: "https://lod.lu/artikel/BEEM1", study: true }
    ]
  }))));

  // Legacy entries are visible to the preview (so HAUS1 merges)…
  assert.deepEqual(preview.mergeIds, ["HAUS1"]);
  assert.deepEqual(preview.newIds, ["BEEM1"]);
  // …but nothing is written or migrated: the legacy key stays untouched.
  assert.equal(JSON.stringify(storageData), before);
  assert.ok(storageData["lodWrapper.entries"], "legacy key must be preserved");
  assert.equal(storageData["lodVault.entries"], undefined, "no migrated copy may be written");
});

test("importJson reports per-category counts from the actual merge", async () => {
  const { store, storageData } = loadSharedStore({
    ["lodVault.entries"]: {
      HAUS1: {
        id: "HAUS1",
        word: "Haus",
        url: "https://lod.lu/artikel/HAUS1",
        favorite: true
      }
    },
    ["lodVault.deleted"]: {
      GONE1: "2026-01-01T00:00:00.000Z"
    }
  });

  const result = await store.importJson(JSON.stringify({
    app: "lodvault",
    version: 2,
    entries: [
      { id: "HAUS1", word: "Haus", url: "https://lod.lu/artikel/HAUS1", study: true },
      { id: "BEEM1", word: "Beem", url: "https://lod.lu/artikel/BEEM1", study: true },
      { id: "GONE1", word: "Gone", url: "https://lod.lu/artikel/GONE1", favorite: true },
      { id: "", word: "No id", favorite: true }
    ]
  }));

  assert.deepEqual({ ...result }, { imported: 3, total: 3, newCount: 1, mergeCount: 1, restoreCount: 1 });
  assert.equal(storageData[store.STORAGE_KEY].HAUS1.study, true);
  assert.equal(storageData[store.STORAGE_KEY].BEEM1.study, true);
  assert.equal(storageData[store.STORAGE_KEY].GONE1.favorite, true);
  assert.equal(storageData[store.DELETED_KEY]?.GONE1, undefined, "restored word must lose its tombstone");
});

test("note autosave failures keep a draft without an automatic retry loop", async () => {
  const { store } = loadSharedStore();
  const dom = new JSDOM('<textarea data-note-id="HAUS1" data-saved-value=""></textarea>');
  const textarea = dom.window.document.querySelector("textarea");
  let attempts = 0;
  const controller = store.createNoteAutosaveController({
    async saveNote() { attempts += 1; throw Error("Storage unavailable"); }
  });
  textarea.value = "Unsaved draft";
  controller.markDirty(textarea, 1);
  await new Promise((resolve) => setTimeout(resolve, 40));
  assert.equal(attempts, 1);
  assert.equal(textarea.dataset.dirty, "true");
  assert.equal(await controller.flush(textarea), false);
  assert.equal(attempts, 2);
  controller.destroy(); dom.window.close();
});

test("createNoteAutosaveController trims, saves, and updates textarea dataset state", async () => {
  const { store } = loadSharedStore();
  const statusUpdates = [];
  const textarea = {
    value: "  remember this  ",
    disabled: false,
    isConnected: true,
    dataset: {
      noteId: "HAUS1",
      savedValue: "",
      dirty: "true"
    }
  };

  const controller = store.createNoteAutosaveController({
    setStatus: (_textarea, message, tone) => statusUpdates.push({ message, tone }),
    saveNote: async (noteId, value) => ({ id: noteId, note: store.normalizeNoteValue(value) })
  });

  await controller.commit(textarea);

  assert.equal(textarea.dataset.savedValue, "remember this");
  assert.equal(textarea.dataset.dirty, "");
  assert.equal(textarea.dataset.saving, "");
  assert.equal(textarea.value, "remember this");
  assert.deepEqual(statusUpdates, [
    { message: "Saving note…", tone: "saving" },
    { message: "Note saved.", tone: "success" }
  ]);
});

test("buildSearchText includes translations and notes in lowercase", () => {
  const { store } = loadSharedStore();

  const text = store.buildSearchText({
    word: "Haus",
    pos: "noun",
    note: "Stone house",
    translations: { en: "House", fr: "Maison" }
  });

  assert.match(text, /haus/);
  assert.match(text, /stone house/);
  assert.match(text, /maison/);
});

test("buildExportHtml renders both sections and can skip the inline search script", () => {
  const { store } = loadSharedStore();
  const html = store.buildExportHtml([
    {
      id: "HAUS1",
      word: "Haus",
      url: "https://lod.lu/artikel/HAUS1",
      favorite: true,
      study: false,
      translations: { en: "house", fr: "maison" }
    },
    {
      id: "BEEM1",
      word: "Beem",
      url: "https://lod.lu/artikel/BEEM1",
      favorite: false,
      study: true
    }
  ], { includeInlineScript: false });

  // The header carries the count; entries render inside the entry-list.
  assert.match(html, /2 saved words/);
  assert.match(html, /class="entry-list"/);
  assert.match(html, /HAUS1/);
  assert.match(html, /chip-list-favorite/);
  assert.match(html, /chip-list-study/);
  assert.match(html, /data-langs="en,fr"/);
  assert.doesNotMatch(html, /input.addEventListener\('input', applySearch\)/);
});

test("buildAnkiExport produces tab-separated file with Anki headers and entry data", () => {
  const { store } = loadSharedStore();
  const text = store.buildAnkiExport([
    {
      id: "HAUS1",
      word: "Haus",
      pos: "NOUN",
      url: "https://lod.lu/artikel/HAUS1",
      favorite: true,
      inflection: "Haiser",
      example: "Eis Haus ass grouss.",
      note: "important word",
      translations: { en: "house", fr: "maison", de: "Haus" }
    },
    {
      id: "BEEM1",
      word: "Beem",
      pos: "NOUN",
      translations: { en: "trees" }
    }
  ]);

  const lines = text.split("\n");
  assert.equal(lines[0], "#separator:Tab");
  assert.equal(lines[1], "#html:true");
  assert.equal(lines[2], "#deck:LODVault");
  assert.equal(lines[3], "#columns:Word\tPOS\tTranslations\tInflection\tExample\tNote\tURL");
  assert.match(lines[4], /^Haus\tNOUN\t/);
  assert.match(lines[4], /house/);
  assert.match(lines[4], /maison/);
  assert.match(lines[4], /Haiser/);
  assert.match(lines[4], /Eis Haus ass grouss\./);
  assert.match(lines[4], /important word/);
  assert.match(lines[4], /lod\.lu\/artikel\/HAUS1/);
  assert.match(lines[5], /^Beem\tNOUN\t/);
  assert.match(lines[5], /trees/);
  assert.equal(lines.length, 6);
});

test("buildAnkiExport escapes HTML in fields", () => {
  const { store } = loadSharedStore();
  const text = store.buildAnkiExport([
    {
      id: "TEST1",
      word: "Test<word>",
      pos: "NOUN",
      translations: { en: 'a "quoted" thing' }
    }
  ]);

  assert.doesNotMatch(text, /Test<word>/);
  assert.match(text, /Test&lt;word&gt;/);
  assert.match(text, /&quot;quoted&quot;/);
});

test("buildAnkiExport skips entries without a word", () => {
  const { store } = loadSharedStore();
  const text = store.buildAnkiExport([
    { id: "EMPTY1", word: "" },
    { id: "HAUS1", word: "Haus", translations: { en: "house" } }
  ]);

  const lines = text.split("\n");
  assert.equal(lines.length, 5); // 4 header lines + 1 data line
  assert.match(lines[4], /^Haus\t/);
});

test("scheduler: a new word takes two steps in the session, then falls due on a whole day", async () => {
  const { store } = loadSharedStore();
  const now = new Date(2026, 5, 10, 20, 30);
  await store.addToList({ id: "HAUS1", word: "Haus" }, "study");
  const first = await store.recordFlashcardReview("HAUS1", 3, "fwd", { now: now.toISOString(), ms: 4200 });
  assert.equal(first.previous, null);
  assert.equal(first.record.srs, 1);
  assert.equal(first.record.st, 1);
  assert.equal(first.record.interval, 0);
  assert.equal(first.record.dueAt, new Date(now.getTime() + 10 * 60000).toISOString());
  assert.deepEqual({ ...first.record.reviews[0] }, { date: now.toISOString(), rating: 2, direction: "fwd", grade: 3, kind: "l", ms: 4200 });
  assert.equal(store.isFlashcardDue(first.record, now), true);

  const later = new Date(now.getTime() + 15 * 60000);
  const second = await store.recordFlashcardReview("HAUS1", 3, "fwd", { now: later.toISOString() });
  assert.equal(second.record.st, 2);
  assert.equal(second.record.interval, 3);
  assert.equal(second.record.dueAt, new Date(2026, 5, 13).toISOString());
  // Fields older builds read are still written, on their 1..3 scale.
  assert.equal(second.record.goodCount, 2);
  assert.equal(second.record.totalReviews, 2);
});

test("scheduler: Again on a review card relearns it and counts a lapse; Easy and Again map to the old scale", async () => {
  const now = new Date(2026, 5, 10, 9);
  const { store } = loadSharedStore({
    "lodVault.flashcardMeta": {
      HAUS1: {
        reviews: [], totalReviews: 6, lastReviewedAt: new Date(2026, 5, 1, 9).toISOString(), dueAt: new Date(2026, 5, 9).toISOString(), interval: 8,
        srs: 1, s: 8, d: 5, st: 2, step: 0, lapses: 0
      }
    }
  });
  await store.addToList({ id: "HAUS1", word: "Haus" }, "study");
  const missed = await store.recordFlashcardReview("HAUS1", 1, "fwd", { now: now.toISOString() });
  assert.equal(missed.record.st, 3);
  assert.equal(missed.record.lapses, 1);
  assert.ok(missed.record.s < 8);
  assert.equal(missed.record.reviews.at(-1).rating, 1);
  assert.equal(missed.record.hardCount, 1);
  const back = await store.recordFlashcardReview("HAUS1", 4, "fwd", { now: new Date(now.getTime() + 600000).toISOString() });
  assert.equal(back.record.st, 2);
  assert.equal(back.record.reviews.at(-1).rating, 3);
  assert.equal(back.record.easyCount, 1);
});

test("scheduler: practising a word that isn't due leaves its schedule alone unless it was missed", async () => {
  const now = new Date(2026, 5, 10, 9);
  const card = {
    reviews: [], totalReviews: 3, lastReviewedAt: new Date(2026, 5, 8).toISOString(), dueAt: new Date(2026, 5, 20).toISOString(), interval: 12,
    srs: 1, s: 12, d: 5, st: 2, step: 0, lapses: 0
  };
  const { store } = loadSharedStore({ "lodVault.flashcardMeta": { HAUS1: card } });
  await store.addToList({ id: "HAUS1", word: "Haus" }, "study");
  const practised = await store.recordFlashcardReview("HAUS1", 3, "fwd", { now: now.toISOString(), kind: "p" });
  assert.equal(practised.record.dueAt, card.dueAt);
  assert.equal(practised.record.s, 12);
  assert.equal(practised.record.interval, 12);
  assert.equal(practised.record.reviews.at(-1).kind, "p");
  assert.equal(store.previewFlashcardIntervals(practised.record, { now, kind: "p" }), null);

  const missed = await store.recordFlashcardReview("HAUS1", 1, "fwd", { now: now.toISOString(), kind: "p" });
  assert.equal(missed.record.dueAt, new Date(2026, 5, 11).toISOString());
  assert.equal(missed.record.s, 12);
  assert.equal(missed.record.lapses, 0);

  // Practice reviews aren't today's reviews.
  const entries = [{ id: "HAUS1", word: "Haus" }];
  assert.equal(store.buildTodayQueue(entries, { HAUS1: { ...practised.record } }, { now }).reviewedToday, 0);
});

test("scheduler: intervals stop at the chosen cap", async () => {
  const now = new Date(2026, 5, 10, 9);
  const card = {
    reviews: [], totalReviews: 9, lastReviewedAt: new Date(2025, 5, 10).toISOString(), dueAt: new Date(2026, 5, 1).toISOString(), interval: 300,
    srs: 1, s: 300, d: 3, st: 2
  };
  const capped = loadSharedStore({ "lodVault.flashcardMeta": { HAUS1: card } });
  await capped.store.addToList({ id: "HAUS1", word: "Haus" }, "study");
  const cappedInterval = (await capped.store.recordFlashcardReview("HAUS1", 4, "fwd", { now: now.toISOString() })).record.interval;
  // Fuzz may only bring a capped interval in, never past the cap.
  assert.ok(cappedInterval <= 365 && cappedInterval >= 365 - 19, String(cappedInterval));
  const longer = loadSharedStore({ "lodVault.flashcardMeta": { HAUS1: card }, "lodVault.flashcardSettings": { maxInterval: 3650 } });
  await longer.store.addToList({ id: "HAUS1", word: "Haus" }, "study");
  assert.ok((await longer.store.recordFlashcardReview("HAUS1", 4, "fwd", { now: now.toISOString() })).record.interval > 365);
});

test("scheduler: a card from an older build migrates on its next review and previews intervals before", async () => {
  const now = new Date(2026, 5, 10, 9);
  const day = (n) => new Date(2026, 5, n, 9).toISOString();
  const legacy = {
    reviews: [{ date: day(1), rating: 2, direction: "fwd" }, { date: day(2), rating: 2, direction: "fwd" }, { date: day(4), rating: 3, direction: "fwd" }],
    totalReviews: 3, goodCount: 2, easyCount: 1, lastReviewedAt: day(4), dueAt: new Date(2026, 5, 9).toISOString(), interval: 5
  };
  const { store } = loadSharedStore({ "lodVault.flashcardMeta": { HAUS1: legacy } });
  const before = await store.getFlashcardMeta();
  assert.equal(before.HAUS1.srs, undefined);
  assert.equal(before.HAUS1.dueAt, legacy.dueAt);
  const preview = store.previewFlashcardIntervals(before.HAUS1, { now, cardId: "HAUS1" });
  assert.ok(preview[3].days > 5);

  await store.addToList({ id: "HAUS1", word: "Haus" }, "study");
  const { record } = await store.recordFlashcardReview("HAUS1", 3, "fwd", { now: now.toISOString() });
  assert.equal(record.srs, 1);
  assert.equal(record.st, 2);
  assert.equal(record.interval, preview[3].days);
});

test("undo restores a card exactly, but never over a newer review", async () => {
  const { store } = loadSharedStore();
  const now = new Date(2026, 5, 10, 9);
  await store.addToList({ id: "HAUS1", word: "Haus" }, "study");
  const first = await store.recordFlashcardReview("HAUS1", 3, "fwd", { now: now.toISOString() });
  const second = await store.recordFlashcardReview("HAUS1", 1, "fwd", { now: new Date(now.getTime() + 60000).toISOString() });
  assert.deepEqual(second.previous, JSON.parse(JSON.stringify(first.record)));

  const stale = await store.undoFlashcardReview("HAUS1", first.previous, first.record.reviews.at(-1).date);
  assert.equal(stale.ok, false);
  assert.equal((await store.getFlashcardMeta()).HAUS1.totalReviews, 2);

  assert.equal((await store.undoFlashcardReview("HAUS1", second.previous, second.record.reviews.at(-1).date)).ok, true);
  assert.deepEqual(JSON.parse(JSON.stringify((await store.getFlashcardMeta()).HAUS1)), JSON.parse(JSON.stringify(first.record)));
  assert.equal((await store.undoFlashcardReview("HAUS1", first.previous, first.record.reviews.at(-1).date)).ok, true);
  assert.equal((await store.getFlashcardMeta()).HAUS1, undefined);
});

test("flashcard settings migrate the old daily target and reject unknown values", () => {
  const { store } = loadSharedStore();
  const defaults = store.normalizeFlashcardSettings({});
  assert.deepEqual({ ...defaults }, { newPerDay: 10, maxReviewsPerDay: null, retention: 0.9, showHard: false, autoplay: "reveal", maxInterval: 365, mode: "self" });
  assert.equal(store.normalizeFlashcardSettings({ dailyTarget: 20 }).newPerDay, 20);
  assert.equal(store.normalizeFlashcardSettings({ dailyTarget: 5, mode: "mc" }).mode, "mc");
  assert.equal(store.normalizeFlashcardSettings({ dailyTarget: null }).newPerDay, null);
  assert.equal(store.normalizeFlashcardSettings({ dailyTarget: 7 }).newPerDay, 10);
  assert.equal(store.normalizeFlashcardSettings({ newPerDay: 0, dailyTarget: 20 }).newPerDay, 0);
  assert.equal(store.normalizeFlashcardSettings({ retention: 0.5, maxReviewsPerDay: 75, autoplay: "loud" }).retention, 0.9);
  assert.equal(store.normalizeFlashcardSettings({ maxReviewsPerDay: 100 }).maxReviewsPerDay, 100);
});

test("Today queue: newPerDay 0 pauses new words and a review limit caps what is offered, not what is due", () => {
  const { store } = loadSharedStore();
  const now = new Date(2026, 5, 10, 9);
  const entries = [];
  const meta = {};
  for (let index = 0; index < 60; index += 1) {
    entries.push({ id: `D${index}`, word: `d${index}` });
    meta[`D${index}`] = { totalReviews: 2, reviews: [], dueAt: new Date(2026, 5, 1).toISOString() };
  }
  entries.push({ id: "NEW", word: "new", study: true });
  const paused = store.buildTodayQueue(entries, meta, { now, newPerDay: 0 });
  assert.equal(paused.newCount, 0);
  const capped = store.buildTodayQueue(entries, meta, { now, newPerDay: 10, maxReviewsPerDay: 50 });
  assert.equal(capped.dueCount, 60);
  assert.equal(capped.dueEntries.length, 50);
  assert.equal(capped.queue.length, 51);
  assert.equal(store.buildTodayQueue(entries, meta, { now, newPerDay: null }).newCount, 1);
});

test("a card is due for the whole local day, including older timestamped schedules", () => {
  const { store } = loadSharedStore();
  const morning = new Date(2026, 5, 10, 9);
  assert.equal(store.isFlashcardDue({ dueAt: new Date(2026, 5, 10, 20).toISOString() }, morning), true);
  assert.equal(store.isFlashcardDue({ dueAt: new Date(2026, 5, 11).toISOString() }, morning), false);
  assert.equal(store.isFlashcardDue({}, morning), false);
});

test("repeated reviews in one sitting don't inflate the interval", async () => {
  const { store } = loadSharedStore();
  const now = new Date(2026, 5, 10, 9).getTime();
  const intervals = [];
  let record;
  for (let index = 0; index < 6; index += 1) {
    await store.addToList({ id: "HAUS1", word: "Haus" }, "study");
    ({ record } = await store.recordFlashcardReview("HAUS1", 3, "fwd", { now: new Date(now + index * 60000).toISOString() }));
    intervals.push(record.interval);
  }
  // Two learning steps, then graduation; more Goods the same day add nothing
  // to stability (recall is certain minutes later).
  assert.equal(record.st, 2);
  assert.equal(record.s, 3.173);
  assert.deepEqual(intervals.slice(0, 3), [0, 3, 4]);
  assert.deepEqual(intervals.slice(3), [4, 4, 4]);
  assert.equal(record.totalReviews, 6);
});

test("streak survives until a whole day has been missed", () => {
  const { store } = loadSharedStore();
  const daysAgo = (days) => {
    const date = new Date();
    date.setDate(date.getDate() - days);
    return store.toLocalDateKey(date);
  };
  assert.equal(store.computeFlashcardStreak([daysAgo(0), daysAgo(1)]), 2);
  assert.equal(store.computeFlashcardStreak([daysAgo(1), daysAgo(2)]), 2);
  assert.equal(store.computeFlashcardStreak([daysAgo(2), daysAgo(3)]), 0);
  assert.equal(store.computeFlashcardStreak([]), 0);
});

test("Today queue: due first by age, then new Study words up to the new-word limit", () => {
  const { store } = loadSharedStore();
  const now = new Date(2026, 5, 10, 9);
  const entry = (id, extra = {}) => ({ id, word: id, study: true, ...extra });
  const entries = [
    entry("NEW2", { createdAt: "2026-06-02T00:00:00.000Z" }),
    entry("NEW1", { createdAt: "2026-06-01T00:00:00.000Z" }),
    entry("NEW3", { createdAt: "2026-06-03T00:00:00.000Z" }),
    entry("HIST", { study: false, history: true }),
    entry("DUE_RECENT"),
    entry("DUE_OLD", { study: false, favorite: true }),
    entry("LATER")
  ];
  const meta = {
    DUE_RECENT: { totalReviews: 1, reviews: [], dueAt: new Date(2026, 5, 9).toISOString() },
    DUE_OLD: { totalReviews: 1, reviews: [], dueAt: new Date(2026, 5, 1).toISOString() },
    LATER: { totalReviews: 1, reviews: [], dueAt: new Date(2026, 5, 20).toISOString() }
  };

  const ids = (queue) => Array.from(queue, (item) => item.id);
  const limit2 = store.buildTodayQueue(entries, meta, { dailyTarget: 2, now });
  assert.deepEqual(ids(limit2.queue), ["DUE_OLD", "DUE_RECENT", "NEW1", "NEW2"]);
  assert.equal(limit2.dueCount, 2);
  assert.equal(limit2.newCount, 2);

  // Due cards don't use up new words (a backlog used to block them forever).
  const limit1 = store.buildTodayQueue(entries, meta, { dailyTarget: 1, now });
  assert.deepEqual(ids(limit1.queue), ["DUE_OLD", "DUE_RECENT", "NEW1"]);
  assert.equal(store.buildTodayQueue(entries, meta, { newPerDay: 1, now }).newCount, 1);

  // No limit means every Study word.
  assert.equal(store.buildTodayQueue(entries, meta, { dailyTarget: 0, now }).newCount, 3);
});

test("Today queue counts cards: reviews of known words and retries don't use new-word slots", () => {
  const { store } = loadSharedStore();
  const now = new Date(2026, 5, 10, 9);
  const at = (hour) => new Date(2026, 5, 10, hour).toISOString();
  const entries = ["NEW1", "NEW2", "NEW3", "OLD"].map((id) => ({ id, word: id, study: true }));
  const meta = {
    // Introduced today, missed, retried, then passed: one new card.
    NEW1: { totalReviews: 3, reviews: [{ date: at(7), rating: 1 }, { date: at(7), rating: 1 }, { date: at(8), rating: 2 }], dueAt: new Date(2026, 5, 11).toISOString() },
    // An old card reviewed (and practised) today.
    OLD: {
      totalReviews: 9,
      reviews: [{ date: at(7), rating: 2 }, { date: at(8), rating: 3 }],
      dueAt: new Date(2026, 5, 20).toISOString()
    }
  };
  const today = store.buildTodayQueue(entries, meta, { dailyTarget: 2, now });
  assert.equal(today.reviewedToday, 2);
  assert.equal(today.newToday, 1);
  assert.equal(today.reviewsToday, 1);
  assert.deepEqual(Array.from(today.newEntries, (entry) => entry.id), ["NEW2"]);
});

test("Today queue halves new words, but never stops them, when the backlog is unusually large", () => {
  const { store } = loadSharedStore();
  const now = new Date(2026, 5, 10, 9);
  const entries = [];
  const meta = {};
  for (let index = 0; index < 30; index += 1) {
    entries.push({ id: `DUE${index}`, word: `d${index}` });
    meta[`DUE${index}`] = { totalReviews: 2, reviews: [], dueAt: new Date(2026, 5, 1).toISOString() };
  }
  for (let index = 0; index < 10; index += 1) entries.push({ id: `NEW${index}`, word: `n${index}`, study: true });

  const today = store.buildTodayQueue(entries, meta, { newPerDay: 10, now });
  assert.equal(today.dueCount, 30);
  assert.equal(today.newReduced, true);
  assert.equal(today.newCount, 5);

  const calm = store.buildTodayQueue(entries.slice(10), meta, { newPerDay: 10, now });
  assert.equal(calm.newReduced, false);
  assert.equal(calm.newCount, 10);
});

test("a reviewed card whose schedule was lost is due again instead of disappearing", () => {
  const { store } = loadSharedStore();
  const now = new Date(2026, 5, 10, 9);
  const lost = { totalReviews: 2, reviews: [], interval: 3 };
  assert.equal(store.isFlashcardDue(lost, now), true);
  assert.equal(store.isFlashcardDue(undefined, now), false);
  const today = store.buildTodayQueue([{ id: "LOST", word: "lost" }], { LOST: lost }, { now });
  assert.equal(today.dueCount, 1);

  // Normalising repairs it: an interval after the last review, else today.
  const repaired = store.normalizeFlashcardMeta({ ...lost, lastReviewedAt: new Date(2026, 5, 1, 12).toISOString() });
  assert.equal(repaired.dueAt, new Date(2026, 5, 4).toISOString());
  const fromLog = store.normalizeFlashcardMeta({ totalReviews: 1, reviews: [{ date: new Date(2026, 5, 2, 8).toISOString(), rating: 2 }] });
  assert.equal(fromLog.dueAt, new Date(2026, 5, 3).toISOString());
  assert.equal(fromLog.lastReviewedAt, new Date(2026, 5, 2, 8).toISOString());
  assert.equal(store.normalizeFlashcardMeta({ totalReviews: 0 }).dueAt, "");
});

test("baseCardId maps skill cards to their word", () => {
  const { store } = loadSharedStore();
  assert.equal(store.baseCardId("HAUS1"), "HAUS1");
  assert.equal(store.baseCardId("HAUS1#pl"), "HAUS1");
  assert.equal(store.baseCardId(""), "");
});

test("synced progress: the latest review wins, totals and history survive, and re-applying is a no-op", async () => {
  const { store } = loadSharedStore();
  await store.addToList({ id: "HAUS1", word: "Haus" }, "study");
  await store.recordFlashcardReview("HAUS1", 2, "fwd");
  const local = (await store.getFlashcardMeta()).HAUS1;
  const later = new Date(Date.parse(local.lastReviewedAt) + 3600e3).toISOString();
  const remote = {
    HAUS1: {
      reviews: [{ date: later, rating: 3, direction: "rev" }],
      totalReviews: 1,
      easyCount: 1,
      lastReviewedAt: later,
      dueAt: "2030-01-01T00:00:00.000Z",
      interval: 9
    },
    BEEM1: {
      reviews: [],
      totalReviews: 4,
      lastReviewedAt: later,
      dueAt: "2030-01-01T00:00:00.000Z",
      interval: 3
    },
    GONE1: { reviews: [], totalReviews: 1, lastReviewedAt: later, interval: 1 }
  };

  const first = await store.applyRemoteFlashcardMeta(remote, { GONE1: later });
  assert.equal(first.changed, true);
  const merged = await store.getFlashcardMeta();
  assert.equal(merged.HAUS1.interval, 9);
  assert.equal(merged.HAUS1.dueAt, "2030-01-01T00:00:00.000Z");
  assert.equal(merged.HAUS1.reviews.length, 2);
  assert.equal(merged.BEEM1.totalReviews, 4);
  assert.equal(merged.GONE1, undefined);

  const second = await store.applyRemoteFlashcardMeta(remote, { GONE1: later });
  assert.equal(second.changed, false);

  // An older record from another device can't roll the schedule back.
  const stale = { HAUS1: { ...remote.HAUS1, lastReviewedAt: "2020-01-01T00:00:00.000Z", interval: 1 } };
  await store.applyRemoteFlashcardMeta(stale, {});
  assert.equal((await store.getFlashcardMeta()).HAUS1.interval, 9);
});

test("merging keeps reviews made in the same second and re-applying writes nothing", async () => {
  const review = (date) => ({ date, rating: 2, direction: "fwd" });
  const reviews = [review("2026-06-10T10:00:10.200Z"), review("2026-06-10T10:00:10.700Z")];
  const { store, storageData } = loadSharedStore({
    "lodVault.flashcardMeta": {
      HAUS1: { reviews, totalReviews: 2, goodCount: 2, lastReviewedAt: "2026-06-10T10:00:10.700Z", dueAt: "2026-06-11T00:00:00.000Z", interval: 1 }
    }
  });
  const remote = {
    HAUS1: { reviews: [review("2026-06-10T10:00:10.000Z")], totalReviews: 2, goodCount: 2, lastReviewedAt: "2026-06-10T10:00:10.000Z", dueAt: "2026-06-11T00:00:00.000Z", interval: 1 }
  };

  const result = await store.applyRemoteFlashcardMeta(remote, {});
  assert.equal(result.changed, false);
  assert.equal(storageData["lodVault.flashcardMeta"].HAUS1.reviews.length, 2);
});

test("Today queue: learning cards first, then reviews weakest first, with a new word after every four", () => {
  const { store } = loadSharedStore();
  const now = new Date(2026, 5, 10, 9);
  const daysAgo = (n) => new Date(2026, 5, 10 - n, 9).toISOString();
  const entries = [];
  const meta = {};
  const add = (id, card, extra = {}) => {
    entries.push({ id, word: id, ...extra });
    if (card) meta[id] = { totalReviews: 3, reviews: [], ...card };
  };
  // Stability 10, last seen 10 days ago: R = 0.9. Stability 2, 10 days: much weaker.
  add("STRONG", { srs: 1, s: 10, d: 5, st: 2, sr: daysAgo(10), dueAt: daysAgo(0) });
  add("WEAK", { srs: 1, s: 2, d: 5, st: 2, sr: daysAgo(10), dueAt: daysAgo(8) });
  add("MID", { srs: 1, s: 5, d: 5, st: 2, sr: daysAgo(10), dueAt: daysAgo(5) });
  add("LEGACY", { interval: 1, lastReviewedAt: daysAgo(30), dueAt: daysAgo(29) });
  add("STEP", { srs: 1, s: 3, d: 5, st: 1, step: 1, sr: now.toISOString(), dueAt: new Date(now.getTime() + 600000).toISOString() });
  add("PAUSED", { srs: 1, s: 2, d: 5, st: 2, sr: daysAgo(10), dueAt: daysAgo(8), suspended: true });
  add("N1", null, { study: true, createdAt: daysAgo(3) });
  add("N2", null, { study: true, createdAt: daysAgo(2) });

  const today = store.buildTodayQueue(entries, meta, { now, newPerDay: 10 });
  assert.deepEqual(Array.from(today.queue, (entry) => entry.id), ["STEP", "LEGACY", "WEAK", "MID", "STRONG", "N1", "N2"]);
  assert.deepEqual(Array.from(today.learning, (entry) => entry.id), ["STEP"]);
  assert.equal(today.dueCount, 5);
  assert.equal(today.learningCount, 1);
  assert.equal(today.suspendedCount, 1);

  // Every fourth review is followed by a new word.
  const many = [];
  const manyMeta = {};
  for (let index = 0; index < 8; index += 1) {
    many.push({ id: `R${index}`, word: `r${index}` });
    manyMeta[`R${index}`] = { totalReviews: 2, reviews: [], dueAt: daysAgo(1), interval: 1, lastReviewedAt: daysAgo(2 + index) };
  }
  many.push({ id: "NA", word: "na", study: true }, { id: "NB", word: "nb", study: true }, { id: "NC", word: "nc", study: true });
  const ids = Array.from(store.buildTodayQueue(many, manyMeta, { now, newPerDay: 10 }).queue, (entry) => entry.id);
  assert.deepEqual(ids.map((id) => id.startsWith("N") ? "N" : "R").join(""), "RRRRNRRRRNN");
});

test("pausing a word keeps its progress, takes it out of Today and syncs as the later change", async () => {
  const now = new Date(2026, 5, 10, 9);
  const card = { reviews: [], totalReviews: 3, lastReviewedAt: new Date(2026, 5, 1).toISOString(), dueAt: new Date(2026, 5, 9).toISOString(), interval: 4 };
  const { store } = loadSharedStore({ "lodVault.flashcardMeta": { HAUS1: card } });
  const paused = await store.setFlashcardSuspended("HAUS1", true);
  assert.equal(paused.changed, true);
  assert.equal(paused.record.suspended, true);
  assert.ok(paused.record.pausedAt);
  assert.equal(store.buildTodayQueue([{ id: "HAUS1", word: "Haus" }], await store.getFlashcardMeta(), { now }).dueCount, 0);
  assert.equal((await store.setFlashcardSuspended("NOPE1", true)).changed, false);

  // A remote record with an older review but a later pause decision wins the pause.
  const later = new Date(Date.parse(paused.record.pausedAt) + 60000).toISOString();
  await store.applyRemoteFlashcardMeta({ HAUS1: { ...card, pausedAt: later } }, {});
  const merged = (await store.getFlashcardMeta()).HAUS1;
  assert.equal(merged.suspended, undefined);
  assert.equal(merged.pausedAt, later);
  assert.equal(merged.totalReviews, 3);
});

for (const mode of ["practice", "precision", "tie"]) {
  test(`progress convergence regression: ${mode}`, async () => {
    const make = (time, s, sr, kind = "r") => ({srs: 1, s, d: 5, st: 2, step: 0, lapses: 0, sr,
      reviews: [{date: time, rating: 2, grade: 3, direction: "fwd", kind}],
      totalReviews: 2, goodCount: 2, lastReviewedAt: time, interval: s, dueAt: "2026-07-01T00:00:00.000Z"});
    const early = "2026-06-10T11:00:00.100Z", late = "2026-06-10T11:00:00.900Z";
    const a = {...make(early, 30, early), st: 1, step: 1};
    const b = mode === "practice" ? make("2026-06-10T12:00:00.000Z", 10, "2026-06-09T11:00:00.000Z", "p")
      : make(mode === "tie" ? early : late, 40, mode === "tie" ? early : late);
    b.suspended = true;
    b.pausedAt = "2026-06-10T13:00:00.123Z";
    const results = [];
    for (const [left, right] of [[a,b], [b,a]]) {
      const {store} = loadSharedStore({"lodVault.flashcardMeta": {HAUS1: left}});
      await store.applyRemoteFlashcardMeta({HAUS1: right}, {});
      const result = (await store.getFlashcardMeta()).HAUS1;
      assert.equal(result.s, mode === "practice" ? 30 : 40);
      assert.equal(result.step, mode === "practice" ? 1 : 0);
      assert.equal(result.suspended, true);
      assert.equal(result.reviews.length, mode === "tie" ? 1 : 2);
      assert.equal(result.pausedAt, b.pausedAt);
      if (mode === "practice") assert.ok(result.reviews.some(r => r.kind === "p"));
      assert.equal((await store.applyRemoteFlashcardMeta({HAUS1: right}, {})).changed, false);
      results.push(JSON.stringify(result));
    }
    assert.equal(results[0], results[1]);
  });
}
