const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { JSDOM } = require("jsdom");

const repoRoot = path.resolve(__dirname, "..", "..");

function runScripts(context, scriptPaths) {
  context.crypto ||= require("node:crypto").webcrypto;
  context.navigator ||= {};
  context.navigator.locks ||= (() => {
    let queue = Promise.resolve();
    return { request(_name, task) {
      const result = queue.then(task, task);
      queue = result.catch(() => {});
      return result;
    } };
  })();
  for (const scriptPath of scriptPaths) {
    const absolutePath = path.isAbsolute(scriptPath) ? scriptPath : path.join(repoRoot, scriptPath);
    const source = fs.readFileSync(absolutePath, "utf8");
    vm.runInNewContext(source, context, { filename: absolutePath });
  }
}

function createChromeEvent() {
  const listeners = new Set();
  return {
    addListener(listener) {
      listeners.add(listener);
    },
    removeListener(listener) {
      listeners.delete(listener);
    },
    dispatch(...args) {
      for (const listener of [...listeners]) {
        listener(...args);
      }
    },
    getListeners() {
      return [...listeners];
    }
  };
}

async function flushAsync(dom, rounds = 3) {
  for (let index = 0; index < rounds; index += 1) {
    await new Promise((resolve) => dom.window.setTimeout(resolve, 0));
  }
}

const COMPRESSION_GLOBALS = typeof CompressionStream !== "undefined"
  ? { CompressionStream, DecompressionStream, ReadableStream: globalThis.ReadableStream, WritableStream: globalThis.WritableStream }
  : {};

function getStorageItemBytes(key, value) {
  return new TextEncoder().encode(String(key ?? "")).length
    + new TextEncoder().encode(JSON.stringify(value)).length;
}

function createChromeStorage(initialData = {}, options = {}) {
  const hasAreas = Boolean(initialData && ("local" in initialData || "sync" in initialData));
  const data = {
    local: structuredClone(hasAreas ? (initialData.local || {}) : initialData),
    sync: structuredClone(hasAreas ? (initialData.sync || {}) : {})
  };
  const onChanged = createChromeEvent();
  const asyncOnChanged = Boolean(options?.asyncOnChanged);

  function dispatchChanges(changes, areaName) {
    if (!Object.keys(changes).length) return;
    if (asyncOnChanged) {
      setTimeout(() => onChanged.dispatch(changes, areaName), 0);
      return;
    }
    onChanged.dispatch(changes, areaName);
  }

  function cloneForStore(value) {
    return value === undefined ? undefined : structuredClone(value);
  }

  function buildGetResult(areaData, keys) {
    if (keys == null) {
      return { ...areaData };
    }

    if (Array.isArray(keys)) {
      return keys.reduce((result, key) => {
        if (key in areaData) {
          result[key] = areaData[key];
        }
        return result;
      }, {});
    }

    if (typeof keys === "string") {
      return keys in areaData ? { [keys]: areaData[keys] } : {};
    }

    if (typeof keys === "object") {
      return Object.entries(keys).reduce((result, [key, fallback]) => {
        result[key] = key in areaData ? areaData[key] : fallback;
        return result;
      }, {});
    }

    return { ...areaData };
  }

  function createAreaStore(areaName) {
    const areaData = data[areaName];

    return {
      async get(keys) {
        return buildGetResult(areaData, keys);
      },
      async getBytesInUse(keys = null) {
        const selected = keys == null
          ? { ...areaData }
          : Array.isArray(keys)
            ? keys.reduce((result, key) => {
                if (key in areaData) result[key] = areaData[key];
                return result;
              }, {})
            : (typeof keys === "string" && keys in areaData ? { [keys]: areaData[keys] } : {});

        return Object.entries(selected).reduce((total, [key, value]) => total + getStorageItemBytes(key, value), 0);
      },
      async set(values) {
        const changes = {};

        for (const [key, value] of Object.entries(values || {})) {
          const oldValue = key in areaData ? cloneForStore(areaData[key]) : undefined;
          const newValue = cloneForStore(value);
          areaData[key] = newValue;
          changes[key] = { oldValue, newValue: cloneForStore(newValue) };
        }

        dispatchChanges(changes, areaName);
      },
      async remove(keys) {
        const list = Array.isArray(keys) ? keys : [keys];
        const changes = {};

        for (const key of list) {
          if (!(key in areaData)) continue;
          changes[key] = { oldValue: cloneForStore(areaData[key]), newValue: undefined };
          delete areaData[key];
        }

        dispatchChanges(changes, areaName);
      }
    };
  }

  return {
    data,
    chrome: {
      storage: {
        local: createAreaStore("local"),
        sync: createAreaStore("sync"),
        onChanged
      },
      runtime: {
        onMessage: {
          addListener() {}
        }
      }
    }
  };
}

function loadSharedStore(initialStorage = {}, options = {}) {
  const { chrome, data } = createChromeStorage(initialStorage, {
    asyncOnChanged: Boolean(options?.asyncStorageEvents)
  });
  const context = {
    chrome,
    console,
    Intl,
    Date,
    JSON,
    Object,
    Array,
    String,
    Number,
    Boolean,
    Promise,
    Blob,
    URL,
    TextEncoder,
    TextDecoder,
    __LOD_SYNC_REPUSH_DELAY_MS__: 0,
    setTimeout,
    clearTimeout,
    ...COMPRESSION_GLOBALS,
    globalThis: null
  };

  context.globalThis = context;
  runScripts(context, [
    "scripts/srs.js",
    "scripts/store-core.js",
    "scripts/note-autosave.js",
    "scripts/entry-presenter.js",
    "scripts/shared.js",
    "scripts/lod-article.js",
    "scripts/lens-lookup.js",
    "scripts/lexicon-store.js"
  ]);

  return {
    store: context.LodVaultStore,
    chrome,
    storageData: data.local,
    syncStorageData: data.sync,
    fullStorageData: data,
    context,
    async flushStorageEvents() {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
  };
}

function loadSyncScript(initialStorage = {}, options = {}) {
  const enableCompression = Boolean(options.enableCompression);
  const { chrome, data } = createChromeStorage(initialStorage);
  const context = {
    chrome,
    console,
    Intl,
    Date,
    JSON,
    Object,
    Array,
    String,
    Number,
    Boolean,
    Promise,
    Blob,
    URL,
    TextEncoder,
    TextDecoder,
    __LOD_SYNC_REPUSH_DELAY_MS__: 0,
    setTimeout,
    clearTimeout,
    ...COMPRESSION_GLOBALS,
    globalThis: null
  };

  context.globalThis = context;
  runScripts(context, [
    "scripts/srs.js",
    "scripts/store-core.js",
    "scripts/note-autosave.js",
    "scripts/entry-presenter.js",
    "scripts/shared.js",
    "scripts/lod-article.js",
    "scripts/lens-lookup.js",
    "scripts/lexicon-store.js",
    "scripts/compress.js",
    "scripts/sync.js"
  ]);

  if (!enableCompression && context.LodVaultCompress) {
    context.LodVaultCompress._setAvailableForTest(false);
  }

  return {
    store: context.LodVaultStore,
    sync: context.LodVaultSync,
    compress: context.LodVaultCompress,
    chrome,
    storageData: data.local,
    syncStorageData: data.sync,
    fullStorageData: data,
    context
  };
}

function loadContentScript({
  html,
  url = "https://lod.lu/artikel/HAUS1",
  title = '„Haus" - LOD',
  storeOverrides = {},
  entryPresenterOverrides = null
} = {}) {
  const dom = new JSDOM(html, { url });
  dom.window.document.title = title;

  let messageListener = null;
  const sentRuntimeMessages = [];
  const chrome = {
    runtime: {
      onMessage: {
        addListener(listener) {
          messageListener = listener;
        }
      },
      async sendMessage(message) {
        sentRuntimeMessages.push(structuredClone(message));
        return { ok: true };
      }
    }
  };

  const LodVaultStore = {
    getIdFromUrl(value) {
      const match = String(value || "").match(/\/artikel\/([^/?#]+)/i);
      return match ? decodeURIComponent(match[1]) : "";
    },
    setHtml(el, markup) {
      const doc = el.ownerDocument;
      const parsed = new doc.defaultView.DOMParser().parseFromString(markup || "", "text/html");
      el.replaceChildren(...parsed.body.childNodes);
    },
    createNoteAutosaveController() {
      return {
        clear() {},
        clearAll() {},
        schedule() {},
        markDirty() {},
        commit() {},
        destroy() {}
      };
    },
    getEntry: async () => null,
    getAutoMode: async () => false,
    recordAutoVisit: async (entry) => ({ ...entry, study: true, history: true, visitCount: 1 }),
    refreshEntryData: async (entry) => entry,
    toggleList: async (entry, listName) => ({ ...entry, [listName]: true }),
    ...storeOverrides
  };

  const source = `${fs.readFileSync(path.join(repoRoot, "scripts/lod-article.js"), "utf8")}
${fs.readFileSync(path.join(repoRoot, "scripts/inpage-ui.js"), "utf8")}
${fs.readFileSync(path.join(repoRoot, "scripts/page-banner.js"), "utf8")}
${fs.readFileSync(path.join(repoRoot, "scripts/content.js"), "utf8")}
;globalThis.__contentTest = {
  cleanWord: LodVaultArticleReader.cleanWord,
  stitchTokens: LodVaultArticleReader.stitchTokens,
  collectText: LodVaultArticleReader.collectText,
  sanitizeHeading: LodVaultArticleReader.sanitizeHeading,
  extractTranslations: LodVaultArticleReader.extractTranslations,
  extractCurrentEntry: LodVaultArticleReader.extractCurrentEntry,
  infoText: LodVaultArticleReader.infoText,
  infoTextFull: LodVaultArticleReader.infoTextFull,
  ensureBanner: bannerController.ensureBanner,
  applyState: bannerController.applyState
};`;

  const context = {
    window: dom.window,
    document: dom.window.document,
    location: dom.window.location,
    history: dom.window.history,
    navigator: dom.window.navigator,
    MutationObserver: dom.window.MutationObserver,
    Event: dom.window.Event,
    Node: dom.window.Node,
    Element: dom.window.Element,
    HTMLElement: dom.window.HTMLElement,
    chrome,
    LodVaultStore,
    LodVaultEntryPresenter: entryPresenterOverrides,
    console,
    URL: dom.window.URL,
    setTimeout: dom.window.setTimeout.bind(dom.window),
    clearTimeout: dom.window.clearTimeout.bind(dom.window),
    globalThis: null
  };

  context.globalThis = context;
  vm.runInNewContext(source, context, { filename: "scripts/content.js" });

  return {
    dom,
    api: context.__contentTest,
    chrome,
    LodVaultStore,
    sentRuntimeMessages,
    getMessageListener: () => messageListener,
    context
  };
}

async function loadPopupScript({
  entries = [],
  currentEntry = null,
  autoMode = false,
  syncLanguages = ["en", "fr", "de"],
  portableBackupMeta = null,
  flashcardMeta = {},
  dailyTarget = 10,
  popupHtml,
  storeOverrides = {},
  lookupOverrides = null,
  syncOverrides = null,
  globals = {}
} = {}) {
  const shared = loadSharedStore();
  const html = popupHtml || fs.readFileSync(path.join(repoRoot, "pages/popup.html"), "utf8");
  const dom = new JSDOM(html, {
    url: "https://extension.test/pages/popup.html",
    pretendToBeVisual: true
  });

  const tabsOnActivated = createChromeEvent();
  const tabsOnUpdated = createChromeEvent();
  const runtimeOnMessage = createChromeEvent();
  const createdTabs = [];
  let currentPortableBackupMeta = structuredClone(portableBackupMeta || {
    lastExportedAt: "",
    entryCount: 0
  });
  let lastVerifiedSyncAt = "";

  const LodVaultStore = {
    STORAGE_KEY: "lodVault.entries",
    LEGACY_STORAGE_KEY: "lodWrapper.entries",
    HISTORY_IMPORT_STATE_KEY: "lodVault.historyImport",
    PORTABLE_BACKUP_KEY: "lodVault.portableBackup",
    FLASHCARD_META_KEY: "lodVault.flashcardMeta",
    DEFAULT_SETTINGS: structuredClone(shared.store.DEFAULT_SETTINGS),
    MAX_SYNC_LANGUAGES: shared.store.MAX_SYNC_LANGUAGES,
    TRANSLATION_LANGUAGE_ORDER: [...shared.store.TRANSLATION_LANGUAGE_ORDER],
    TRANSLATION_LANGUAGE_LABELS: { ...shared.store.TRANSLATION_LANGUAGE_LABELS },
    TRANSLATION_LANGUAGE_CHIP_LABELS: { ...shared.store.TRANSLATION_LANGUAGE_CHIP_LABELS },
    normalizePortableBackupMeta: shared.store.normalizePortableBackupMeta,
    createNoteAutosaveController: shared.store.createNoteAutosaveController,
    escapeHtml: shared.store.escapeHtml,
    setHtml: shared.store.setHtml,
    formatWhen: (value) => value || "",
    buildSearchText: shared.store.buildSearchText,
    buildMeaningText: shared.store.buildMeaningText,
    buildMeaningChipsMarkup: shared.store.buildMeaningChipsMarkup,
    buildMeaningCollapsibleMarkup: shared.store.buildMeaningCollapsibleMarkup,
    buildMeaningRowsMarkup: shared.store.buildMeaningRowsMarkup,
    getPrimaryMeaning: shared.store.getPrimaryMeaning,
    describeListAction: shared.store.describeListAction,
    async getAutoMode() {
      return autoMode;
    },
    async getSyncLanguages() {
      return [...syncLanguages];
    },
    async getEntries() {
      return entries.map((entry) => structuredClone(entry));
    },
    async getEntry(id) {
      const entry = entries.find((item) => item.id === id);
      return entry ? structuredClone(entry) : null;
    },
    async setAutoMode(nextValue) {
      autoMode = Boolean(nextValue);
      return autoMode;
    },
    async setSyncLanguages(nextLanguages) {
      syncLanguages = shared.store.normalizeSyncLanguages(nextLanguages);
      return [...syncLanguages];
    },
    async recordAutoVisit(entry) {
      return { ...entry, study: true, history: true, visitCount: 1 };
    },
    async toggleList(entry, listName) {
      return { ...entry, [listName]: !entry?.[listName] };
    },
    async removeEntry() {},
    async restoreEntry(entry) {
      return structuredClone(entry);
    },
    async saveNote(id, note) {
      return { id, note: shared.store.normalizeNoteValue(note) };
    },
    async importJson() {},
    async previewJsonImport() {
      return null;
    },
    async importBrowserHistory() {
      return { imported: 0, scanned: 0, skippedExisting: 0, ignored: 0, total: entries.length };
    },
    async getHistoryImportState() {
      return { status: "idle", queue: [], failedIds: [], addedEntries: [] };
    },
    async getPortableBackupMeta() {
      return structuredClone(shared.store.normalizePortableBackupMeta(currentPortableBackupMeta));
    },
    async markPortableBackupExported(summary = {}) {
      currentPortableBackupMeta = shared.store.normalizePortableBackupMeta({
        lastExportedAt: new Date().toISOString(),
        entryCount: summary?.entryCount,
        reviewCount: summary?.reviewCount
      });
      return structuredClone(currentPortableBackupMeta);
    },
    async getSettings() {
      return { autoMode, syncLanguages: [...syncLanguages], lastVerifiedSyncAt };
    },
    async markSyncVerified() {
      lastVerifiedSyncAt = new Date().toISOString();
      return lastVerifiedSyncAt;
    },
    async getFlashcardMeta() {
      return structuredClone(flashcardMeta);
    },
    async getFlashcardSettings() {
      return shared.store.normalizeFlashcardSettings({ dailyTarget });
    },
    normalizeFlashcardSettings: shared.store.normalizeFlashcardSettings,
    buildTodayQueue: shared.store.buildTodayQueue,
    FLASHCARD_SETTINGS_KEY: "lodVault.flashcardSettings",
    collectBackupSections(options) {
      return shared.store.collectBackupSections(options);
    },
    buildJsonExport(entriesToExport, options) {
      return shared.store.buildJsonExport(entriesToExport, options);
    },
    buildExportHtml(entriesToExport, options) {
      return shared.store.buildExportHtml(entriesToExport, options);
    },
    buildAnkiExport(entriesToExport) {
      return shared.store.buildAnkiExport(entriesToExport);
    },
    downloadTextFile() {},
    ...storeOverrides
  };

  const popupStorage = createChromeStorage({});

  const chrome = {
    storage: popupStorage.chrome.storage,
    tabs: {
      onActivated: tabsOnActivated,
      onUpdated: tabsOnUpdated,
      async query() {
        return currentEntry
          ? [{ id: 1, active: true, url: currentEntry.url || "https://lod.lu/artikel/HAUS1" }]
          : [];
      },
      async sendMessage(_tabId, message) {
        if (message?.type === "lodvault:get-current-entry") {
          return { entry: currentEntry };
        }
        if (message?.type === "lodvault:toggle-list") {
          return { entry: currentEntry ? { ...currentEntry, [message.listName]: true } : null, sourceEntry: currentEntry };
        }
        return { ok: true };
      },
      async create({ url }) {
        createdTabs.push(url);
      }
    },
    runtime: {
      getURL(relativePath) {
        return `chrome-extension://test/${relativePath}`;
      },
      onMessage: runtimeOnMessage
    },
    permissions: {
      async request() {
        return true;
      },
      async contains() {
        return true;
      }
    }
  };

  const POPUP_MODULE_PATHS = [
    "scripts/icons.js",
    "scripts/popup-sync.js",
    "scripts/popup-current.js",
    "scripts/popup-list.js",
    "scripts/lens-lookup.js",
    "scripts/lexicon-store.js",
    "scripts/popup-lookup.js",
    "scripts/popup-backup.js",
    "scripts/popup-study.js"
  ];
  const popupModulesSource = POPUP_MODULE_PATHS
    .map((modulePath) => fs.readFileSync(path.join(repoRoot, modulePath), "utf8"))
    .join("\n");

  const source = `${popupModulesSource}
if (globalThis.__lookupOverrides) Object.assign(globalThis.LodVaultLensLookup, globalThis.__lookupOverrides);
${fs.readFileSync(path.join(repoRoot, "scripts/popup-app.js"), "utf8")}
${fs.readFileSync(path.join(repoRoot, "scripts/popup.js"), "utf8")}
;globalThis.__popupTest = {
  state: popupApp.state,
  elements: popupApp.elements,
  renderList: popupApp.renderList,
  renderSavedList: popupApp.renderSavedList,
  refreshCurrentPage: popupApp.refreshCurrentPage,
  formatSearchStatus: popupApp.formatSearchStatus,
  syncFeedbackFooter: popupApp.syncFeedbackFooter,
  destroy: popupApp.destroy
};`;

  const context = {
    window: dom.window,
    document: dom.window.document,
    location: dom.window.location,
    navigator: dom.window.navigator,
    Event: dom.window.Event,
    Node: dom.window.Node,
    Element: dom.window.Element,
    HTMLElement: dom.window.HTMLElement,
    chrome,
    LodVaultStore,
    LodVaultSync: syncOverrides || undefined,
    __lookupOverrides: lookupOverrides,
    LodVaultStoreCore: shared.store,
    console,
    URL: dom.window.URL,
    Blob,
    setTimeout: dom.window.setTimeout.bind(dom.window),
    clearTimeout: dom.window.clearTimeout.bind(dom.window),
    ...globals,
    globalThis: null
  };

  context.globalThis = context;
  vm.runInNewContext(source, context, { filename: "scripts/popup.js" });

  dom.window.document.dispatchEvent(new dom.window.Event("DOMContentLoaded", { bubbles: true }));
  await flushAsync(dom);

  return {
    dom,
    api: context.__popupTest,
    chrome,
    createdTabs,
    context,
    LodVaultStore,
    runtimeOnMessage,
    tabsOnActivated,
    tabsOnUpdated
  };
}

async function loadFlashcardsScript({ entries = [], storeOverrides = {}, localStorage = {}, url = "https://extension.test/pages/flashcards.html", globals = {} } = {}) {
  const shared = loadSharedStore();
  const html = fs.readFileSync(path.join(repoRoot, "pages/flashcards.html"), "utf8");
  const dom = new JSDOM(html, {
    url,
    pretendToBeVisual: true
  });

  let currentEntries = entries.map((entry) => structuredClone(entry));
  const storageData = structuredClone(localStorage);
  const storageOnChanged = createChromeEvent();
  const local = {
    async get(keys) {
      return (Array.isArray(keys) ? keys : [keys]).reduce((data, key) => {
        if (key in storageData) data[key] = structuredClone(storageData[key]);
        return data;
      }, {});
    },
    async set(values) {
      Object.assign(storageData, structuredClone(values));
    },
    async remove(key) {
      delete storageData[key];
    }
  };

  const LodVaultStore = {
    STORAGE_KEY: "lodVault.entries",
    LEGACY_STORAGE_KEY: "lodWrapper.entries",
    FLASHCARD_META_KEY: "lodVault.flashcardMeta",
    DEFAULT_SETTINGS: { syncLanguages: ["en", "fr", "de"] },
    TRANSLATION_LANGUAGE_LABELS: { ...shared.store.TRANSLATION_LANGUAGE_LABELS },
    normalizeFlashcardMeta: shared.store.normalizeFlashcardMeta,
    computeFlashcardStreak: shared.store.computeFlashcardStreak,
    toLocalDateKey: shared.store.toLocalDateKey,
    isFlashcardDue: shared.store.isFlashcardDue,
    normalizeFlashcardSettings: shared.store.normalizeFlashcardSettings,
    previewFlashcardIntervals: shared.store.previewFlashcardIntervals,
    buildTodayQueue: shared.store.buildTodayQueue,
    FLASHCARD_SETTINGS_KEY: "lodVault.flashcardSettings",
    escapeHtml: shared.store.escapeHtml,
    setHtml: shared.store.setHtml,
    buildMeaningRowsMarkup: shared.store.buildMeaningRowsMarkup,
    getPrimaryMeaning: shared.store.getPrimaryMeaning,
    async getEntries() {
      return currentEntries.map((entry) => structuredClone(entry));
    },
    async getFlashcardMeta() {
      return {};
    },
    async recordFlashcardReview() {
      return {};
    },
    ...storeOverrides
  };

  const chrome = {
    storage: {
      local,
      onChanged: storageOnChanged
    }
  };

  const source = `${fs.readFileSync(path.join(repoRoot, "scripts/flashcards.js"), "utf8")}
;globalThis.__flashcardsTest = { state, elements, loadEntries, renderDeck, handleStorageChange };`;

  const context = {
    window: dom.window,
    document: dom.window.document,
    location: dom.window.location,
    navigator: dom.window.navigator,
    Event: dom.window.Event,
    KeyboardEvent: dom.window.KeyboardEvent,
    Node: dom.window.Node,
    Element: dom.window.Element,
    HTMLElement: dom.window.HTMLElement,
    chrome,
    LodVaultStore,
    console,
    URL: dom.window.URL,
    URLSearchParams: dom.window.URLSearchParams,
    setTimeout: dom.window.setTimeout.bind(dom.window),
    clearTimeout: dom.window.clearTimeout.bind(dom.window),
    ...globals,
    globalThis: null
  };

  context.globalThis = context;
  for (const name of ["icons", "lexicon-store", "answer-grader", "card-registry", "flashcards-exercises"]) {
    vm.runInNewContext(fs.readFileSync(path.join(repoRoot, `scripts/${name}.js`), "utf8"), context, { filename: `scripts/${name}.js` });
  }
  vm.runInNewContext(source, context, { filename: "scripts/flashcards.js" });

  dom.window.document.dispatchEvent(new dom.window.Event("DOMContentLoaded", { bubbles: true }));
  await flushAsync(dom);

  return {
    dom,
    api: context.__flashcardsTest,
    chrome,
    storageOnChanged,
    storageData,
    setEntries(nextEntries) {
      currentEntries = nextEntries.map((entry) => structuredClone(entry));
    },
    context,
    LodVaultStore
  };
}

function loadBackgroundScript(initialStorage = {}) {
  const { chrome, data } = createChromeStorage(initialStorage);
  const runtimeOnInstalled = createChromeEvent();
  const runtimeOnStartup = createChromeEvent();
  const runtimeOnMessage = createChromeEvent();
  const contextMenusOnClicked = createChromeEvent();
  const commandsOnCommand = createChromeEvent();
  const reloadedTabIds = [];
  const createdContextMenus = [];
  const removedContextMenus = [];
  const executedScripts = [];
  const insertedCss = [];
  const registeredContentScripts = [];
  const unregisteredContentScripts = [];
  const grantedOrigins = new Set();
  const permissionRequests = [];
  const permissionContainsCalls = [];
  const permissionsOnAdded = createChromeEvent();
  const permissionsOnRemoved = createChromeEvent();

  chrome.runtime.getURL = (relativePath) => path.join(repoRoot, relativePath);
  chrome.runtime.id = "lodvault-test";
  chrome.runtime.onInstalled = runtimeOnInstalled;
  chrome.runtime.onStartup = runtimeOnStartup;
  chrome.runtime.onMessage = runtimeOnMessage;
  chrome.runtime.lastError = null;
  chrome.tabs = {
    async query() {
      return [];
    },
    async get(tabId) {
      return { id: tabId, url: "https://example.com/" };
    },
    async reload(tabId) {
      reloadedTabIds.push(tabId);
    }
  };
  chrome.contextMenus = {
    onClicked: contextMenusOnClicked,
    async removeAll() {
      removedContextMenus.push(true);
      createdContextMenus.length = 0;
    },
    async create(options) {
      createdContextMenus.push(structuredClone(options));
    }
  };
  chrome.commands = {
    onCommand: commandsOnCommand
  };
  const badgeTexts = [];
  const createdAlarms = [];
  const alarmsOnAlarm = createChromeEvent();
  chrome.action = {
    async setBadgeText(details) {
      badgeTexts.push(details.text);
    },
    async setBadgeBackgroundColor() {},
    async setTitle() {}
  };
  chrome.alarms = {
    onAlarm: alarmsOnAlarm,
    create(name, details) {
      createdAlarms.push({ name, ...details });
    }
  };
  chrome.scripting = {
    async insertCSS(details) {
      insertedCss.push(structuredClone(details));
    },
    async executeScript(details) {
      executedScripts.push(details);
      if (typeof details?.func === "function") {
        return [{ result: await details.func(...(details.args || [])) }];
      }
      return [];
    },
    async unregisterContentScripts(details = {}) {
      unregisteredContentScripts.push(structuredClone(details));
    },
    async registerContentScripts(details = []) {
      registeredContentScripts.push(structuredClone(details));
    }
  };
  chrome.permissions = {
    onAdded: permissionsOnAdded,
    onRemoved: permissionsOnRemoved,
    async getAll() {
      return { origins: [...grantedOrigins] };
    },
    async contains(details = {}) {
      const origins = Array.isArray(details.origins) ? details.origins : [];
      permissionContainsCalls.push(structuredClone(origins));
      return origins.every((origin) => grantedOrigins.has(origin));
    },
    async request(details = {}) {
      const origins = Array.isArray(details.origins) ? details.origins : [];
      permissionRequests.push(structuredClone(origins));
      origins.forEach((origin) => grantedOrigins.add(origin));
      return true;
    }
  };

  // Runs the generated bundle the manifest ships, so a stale bundle fails here.
  const context = {
    chrome,
    console,
    Intl,
    Date,
    JSON,
    Object,
    Array,
    String,
    Number,
    Boolean,
    Promise,
    Blob,
    URL,
    TextEncoder,
    TextDecoder,
    AbortSignal,
    crypto: require("node:crypto").webcrypto,
    __LOD_SYNC_PUSH_DEBOUNCE_MS__: 10,
    __LOD_SYNC_REPUSH_DELAY_MS__: 0,
    setTimeout,
    clearTimeout,
    ...COMPRESSION_GLOBALS,
    globalThis: null
  };

  context.globalThis = context;
  const source = fs.readFileSync(path.join(repoRoot, "scripts/background-bundle.js"), "utf8");
  vm.runInNewContext(source, context, { filename: "scripts/background-bundle.js" });

  function dispatchRuntimeMessage(message, sender = null) {
    return new Promise((resolve) => {
      const listener = runtimeOnMessage.getListeners()[0];
      listener(message, sender, resolve);
    });
  }

  return {
    chrome,
    storageData: data.local,
    syncStorageData: data.sync,
    fullStorageData: data,
    context,
    badgeTexts,
    createdAlarms,
    alarmsOnAlarm,
    runtimeOnInstalled,
    runtimeOnStartup,
    runtimeOnMessage,
    contextMenusOnClicked,
    commandsOnCommand,
    reloadedTabIds,
    createdContextMenus,
    removedContextMenus,
    executedScripts,
    insertedCss,
    registeredContentScripts,
    unregisteredContentScripts,
    permissionRequests,
    permissionContainsCalls,
    permissionsOnAdded,
    permissionsOnRemoved,
    dispatchRuntimeMessage,
    dispatchStoreMutation(message, sender = { id: chrome.runtime.id, url: chrome.runtime.getURL("pages/popup.html") }) {
      return dispatchRuntimeMessage(message, sender);
    }
  };
}

async function loadImportPage({ storeOverrides = {} } = {}) {
  const html = fs.readFileSync(path.join(repoRoot, "pages/import.html"), "utf8");

  // Parse script tags in document order so the test loads exactly what the
  // page loads. If a script is ever removed from import.html, it will not be
  // loaded here and the test will fail — the mock cannot mask a missing
  // dependency.
  const scriptPaths = [...html.matchAll(/<script\s+src="\.\.\/([^"]+)"\s*><\/script>/g)]
    .map((match) => match[1]);

  const dom = new JSDOM(html, {
    url: "https://extension.test/pages/import.html",
    pretendToBeVisual: true
  });

  const { chrome: storageChrome, data } = createChromeStorage();
  const removedTabIds = [];

  const chrome = {
    storage: storageChrome.storage,
    runtime: {
      onMessage: { addListener() {} },
      getURL: (relativePath) => `chrome-extension://test/${relativePath}`,
      async sendMessage() {
        return { ok: true };
      }
    },
    tabs: {
      async getCurrent() {
        return { id: 42 };
      },
      async remove(tabId) {
        removedTabIds.push(tabId);
      }
    }
  };

  const locksStub = (() => {
    let queue = Promise.resolve();
    return { request(_name, task) {
      const result = queue.then(task, task);
      queue = result.catch(() => {});
      return result;
    } };
  })();

  const context = {
    window: dom.window,
    document: dom.window.document,
    location: dom.window.location,
    navigator: Object.assign(Object.create(Object.getPrototypeOf(dom.window.navigator)), dom.window.navigator, { locks: locksStub }),
    localStorage: dom.window.localStorage,
    matchMedia: typeof dom.window.matchMedia === "function"
      ? dom.window.matchMedia.bind(dom.window)
      : () => ({ matches: false, media: "", addEventListener() {}, removeEventListener() {} }),
    getComputedStyle: typeof dom.window.getComputedStyle === "function"
      ? dom.window.getComputedStyle.bind(dom.window)
      : () => ({ getPropertyValue: () => "" }),
    requestAnimationFrame: typeof dom.window.requestAnimationFrame === "function"
      ? dom.window.requestAnimationFrame.bind(dom.window)
      : (cb) => setTimeout(cb, 0),
    Event: dom.window.Event,
    Node: dom.window.Node,
    Element: dom.window.Element,
    HTMLElement: dom.window.HTMLElement,
    chrome,
    console,
    URL: dom.window.URL,
    URLSearchParams: dom.window.URLSearchParams,
    TextEncoder,
    TextDecoder,
    Intl,
    Date,
    JSON,
    Object,
    Array,
    String,
    Number,
    Boolean,
    Promise,
    Blob,
    structuredClone,
    crypto: require("node:crypto").webcrypto,
    setTimeout: dom.window.setTimeout.bind(dom.window),
    clearTimeout: dom.window.clearTimeout.bind(dom.window),
    ...COMPRESSION_GLOBALS,
    globalThis: null
  };

  context.globalThis = context;

  for (const scriptPath of scriptPaths) {
    const absolutePath = path.join(repoRoot, scriptPath);
    const source = fs.readFileSync(absolutePath, "utf8");
    vm.runInNewContext(source, context, { filename: absolutePath });
  }

  // Apply test overrides to the real store after all scripts have loaded.
  if (context.LodVaultStore) {
    Object.assign(context.LodVaultStore, storeOverrides);
  }

  await flushAsync(dom);

  return {
    dom,
    chrome,
    context,
    store: context.LodVaultStore,
    removedTabIds,
    storageData: data.local,
    syncStorageData: data.sync
  };
}

module.exports = {
  runScripts,
  loadSharedStore,
  loadSyncScript,
  loadContentScript,
  loadPopupScript,
  loadFlashcardsScript,
  loadBackgroundScript,
  loadImportPage
};
