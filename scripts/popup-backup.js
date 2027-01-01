(() => {
  function createBackupModule(ctx) {
    const { store, chromeApi, state, elements } = ctx;


    const HISTORY_IMPORT_RANGE_DAYS = Object.freeze({
      "7d": 7,
      "30d": 30,
      "90d": 90,
      "365d": 365,
      all: 0
    });
    const HISTORY_IMPORT_RANGE_LABELS = Object.freeze({
      "7d": "the last 7 days",
      "30d": "the last 30 days",
      "90d": "the last 90 days",
      "365d": "the last year",
      all: "all time"
    });

    function normalizePortableBackupMeta(meta = {}) {
      if (typeof store.normalizePortableBackupMeta === "function") {
        return store.normalizePortableBackupMeta(meta);
      }

      const lastExportedAt = typeof meta?.lastExportedAt === "string" ? meta.lastExportedAt : "";
      const timestamp = Date.parse(lastExportedAt);

      return {
        lastExportedAt: Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : "",
        entryCount: Math.max(0, Number(meta?.entryCount) || 0),
        reviewCount: Math.max(0, Number(meta?.reviewCount) || 0)
      };
    }

    function getEntryChangeTimestamp(entry = {}) {
      return Math.max(
        Date.parse(entry?.updatedAt || "") || 0,
        Date.parse(entry?.lastVisitedAt || "") || 0,
        Date.parse(entry?.createdAt || "") || 0
      );
    }

    function getLatestVaultChangeTimestamp(entries = []) {
      return entries.reduce((latest, entry) => Math.max(latest, getEntryChangeTimestamp(entry)), 0);
    }

    function setPortableBackupStatus(message, options = {}) {
      if (!elements.portableBackupStatus) return;

      const tone = options.tone || "";
      const chipLabel = options.chipLabel || "";
      const showAction = Boolean(options.showAction);
      const visualTone = tone || "neutral";

      elements.portableBackupStatus.textContent = message;
      elements.portableBackupStatus.classList.remove("is-success", "is-error", "is-warning");
      if (tone === "success") {
        elements.portableBackupStatus.classList.add("is-success");
      } else if (tone === "error") {
        elements.portableBackupStatus.classList.add("is-error");
      } else if (tone === "warning") {
        elements.portableBackupStatus.classList.add("is-warning");
      }

      if (elements.portableBackupCard) {
        elements.portableBackupCard.classList.remove("is-success", "is-warning", "is-error", "is-neutral");
        elements.portableBackupCard.classList.add(`is-${visualTone}`);
      }

      if (elements.portableBackupChip) {
        elements.portableBackupChip.textContent = chipLabel;
        elements.portableBackupChip.classList.remove("is-success", "is-warning", "is-error", "is-neutral");
        elements.portableBackupChip.classList.add(`is-${visualTone}`);
      }

      // One entry point: Back up now is the card's primary action while a
      // backup is missing or stale, and a quiet secondary button otherwise.
      if (elements.exportJson) {
        elements.exportJson.classList.toggle("btn-primary", showAction);
        elements.exportJson.classList.toggle("btn-ghost", !showAction);
      }
    }

    function describePortableBackupStatus() {
      const meta = normalizePortableBackupMeta(state.portableBackupMeta);
      const exportedAt = meta.lastExportedAt;
      const backupCount = Math.max(0, Number(meta.entryCount) || 0);
      const reviewCount = Math.max(0, Number(meta.reviewCount) || 0);
      const currentCount = Math.max(0, Number(state.savedEntries?.length) || 0);
      const hasEntries = currentCount > 0;

      if (!exportedAt) {
        return hasEntries
          ? {
              message: "No backup created yet. Back up before uninstalling or switching versions.",
              tone: "warning",
              chipLabel: "Never",
              showAction: true
            }
          : {
              message: "Create a JSON backup when you want a file you can restore later.",
              tone: "",
              chipLabel: "Never",
              showAction: false
            };
      }

      const when = typeof store.formatWhen === "function"
        ? store.formatWhen(exportedAt)
        : exportedAt;
      const latestVaultChange = getLatestVaultChangeTimestamp(state.savedEntries);
      const exportTimestamp = Date.parse(exportedAt) || 0;
      const currentReviewCount = Math.max(0, Number(state.flashcardReviewCount) || 0);
      const hasUnsavedChanges = latestVaultChange > exportTimestamp
        || backupCount !== currentCount
        || reviewCount !== currentReviewCount;
      const countLabel = `${backupCount} word${backupCount === 1 ? "" : "s"}`;

      if (hasUnsavedChanges) {
        return {
          message: `Last portable backup: ${when} · ${countLabel}. Newer local changes are not included yet.`,
          tone: "warning",
          chipLabel: "Needs backup",
          showAction: true
        };
      }

      return {
        message: `Last portable backup: ${when} · ${countLabel}. This backup survives uninstall.`,
        tone: "success",
        chipLabel: "Up to date",
        showAction: false
      };
    }

    function renderPortableBackupStatus() {
      const nextState = describePortableBackupStatus();
      setPortableBackupStatus(nextState.message, nextState);
    }

    async function refreshPortableBackupMeta() {
      const [flashcards, backup] = await Promise.allSettled([
        typeof store.getFlashcardMeta === "function" ? store.getFlashcardMeta() : {},
        typeof store.getPortableBackupMeta === "function" ? store.getPortableBackupMeta() : {}
      ]);

      const flashcardMeta = flashcards.status === "fulfilled" ? (flashcards.value || {}) : {};
      state.flashcardReviewCount = Object.values(flashcardMeta).reduce(
        (total, card) => total + (Math.max(0, Number(card?.totalReviews) || 0)),
        0
      );
      state.portableBackupReady = true;

      if (backup.status === "fulfilled") {
        state.portableBackupMeta = normalizePortableBackupMeta(backup.value);
        renderPortableBackupStatus();
        return;
      }

      state.portableBackupMeta = normalizePortableBackupMeta({});
      setPortableBackupStatus("Portable backup status unavailable.", {
        tone: "error",
        chipLabel: "Error",
        showAction: false
      });
    }

    function normalizeHistoryImportRange(value) {
      const key = String(value || "");
      return Object.prototype.hasOwnProperty.call(HISTORY_IMPORT_RANGE_DAYS, key)
        ? key
        : "all";
    }

    function getHistoryImportStartTime(rangeKey) {
      const normalizedRange = normalizeHistoryImportRange(rangeKey);
      const days = Number(HISTORY_IMPORT_RANGE_DAYS[normalizedRange]) || 0;
      if (!days) return 0;

      const DAY_MS = 24 * 60 * 60 * 1000;
      return Math.max(0, Date.now() - (days * DAY_MS));
    }

    function getHistoryImportRangeLabel(rangeKey) {
      const normalizedRange = normalizeHistoryImportRange(rangeKey);
      return HISTORY_IMPORT_RANGE_LABELS[normalizedRange] || HISTORY_IMPORT_RANGE_LABELS.all;
    }

    function supportsBrowserHistoryImport() {
      return typeof store.importBrowserHistory === "function";
    }

    function renderBrowserHistoryImportAction() {
      if (!elements.importBrowserHistory) return;

      if (!supportsBrowserHistoryImport()) {
        elements.importBrowserHistory.classList.add("is-hidden");
        elements.importHistoryRangeRow?.classList.add("is-hidden");
        return;
      }

      elements.importBrowserHistory.classList.remove("is-hidden");
      elements.importHistoryRangeRow?.classList.remove("is-hidden");
      elements.importBrowserHistory.disabled = state.browserHistoryImporting;
      elements.importBrowserHistory.textContent = state.browserHistoryImporting
        ? "Importing…"
        : "Import history";

      if (elements.importHistoryRange) {
        elements.importHistoryRange.value = normalizeHistoryImportRange(state.historyImportRange);
        elements.importHistoryRange.disabled = state.browserHistoryImporting;
      }

      ctx.sync.renderSyncNowAction();
    }

    function onHistoryImportRangeChange(event) {
      state.historyImportRange = normalizeHistoryImportRange(event?.target?.value);
      renderBrowserHistoryImportAction();
    }

    async function refreshHistoryImportState() {
      if (typeof store.getHistoryImportState !== "function") return;

      try {
        const importState = await store.getHistoryImportState();
        if (importState && (importState.scanned || importState.imported || importState.queue?.length || importState.hydrated || importState.failed)) {
          state.historyImportReport = {
            ...state.historyImportReport,
            ...importState,
            addedEntries: Array.isArray(importState.addedEntries) ? importState.addedEntries : (state.historyImportReport?.addedEntries || []),
            rangeLabel: state.historyImportReport?.rangeLabel || getHistoryImportRangeLabel(state.historyImportRange)
          };
        }
        renderHistoryImportReport();
      } catch {
        // Ignore import progress read failures.
      }
    }

    function renderHistoryImportReport() {
      if (!elements.importHistoryReport || !elements.importHistoryReportSummary || !elements.importHistoryReportList) {
        return;
      }

      const report = state.historyImportReport;
      if (!report) {
        elements.importHistoryReport.classList.add("is-hidden");
        elements.importHistoryReportSummary.textContent = "";
        elements.importHistoryReportList.innerHTML = "";
        return;
      }

      const scanned = Number(report.scanned) || 0;
      const imported = Number(report.imported) || 0;
      const skippedExisting = Number(report.skippedExisting) || 0;
      const ignored = Number(report.ignored) || 0;
      const queued = Math.max(0, Number(report.queued) || 0);
      const hydrated = Math.max(0, Number(report.hydrated) || 0);
      const failed = Math.max(0, Number(report.failed) || 0);
      const pending = Array.isArray(report.queue) ? report.queue.length : 0;
      const progressSummary = queued
        ? ` Hydration: ${hydrated}/${queued} ready${failed ? `, ${failed} failed` : ""}${pending ? `, ${pending} pending` : ""}.`
        : "";

      elements.importHistoryReportSummary.textContent = `Import report (${report.rangeLabel}): scanned ${scanned}, imported ${imported}, already saved ${skippedExisting}, ignored ${ignored}.${progressSummary}`;

      const addedEntries = Array.isArray(report.addedEntries) ? report.addedEntries : [];
      if (!addedEntries.length) {
        elements.importHistoryReportList.innerHTML = "";
      } else {
        const chips = addedEntries
          .map((entry) => {
            const label = String(entry?.word || entry?.id || "").trim();
            return label
              ? `<span class="history-import-report-item">${store.escapeHtml(label)}</span>`
              : "";
          })
          .filter(Boolean);

        if (imported > addedEntries.length) {
          chips.push(`<span class="history-import-report-item">+${store.escapeHtml(String(imported - addedEntries.length))} more</span>`);
        }

        LodVaultStore.setHtml(elements.importHistoryReportList, chips.join(""));
      }

      elements.importHistoryReport.classList.remove("is-hidden");
    }

    async function requestBrowserHistoryPermission() {
      const permissionsApi = chromeApi.permissions;
      if (!permissionsApi || typeof permissionsApi.request !== "function") {
        return true;
      }

      try {
        const granted = await permissionsApi.request({ permissions: ["history"] });
        if (granted) return true;
      } catch {
        // Ignore and fallback to contains checks below.
      }

      if (typeof permissionsApi.contains === "function") {
        try {
          return Boolean(await permissionsApi.contains({ permissions: ["history"] }));
        } catch {
          return false;
        }
      }

      return false;
    }

    async function importFromBrowserHistory() {
      if (state.browserHistoryImporting || !supportsBrowserHistoryImport()) return;

      const selectedRange = normalizeHistoryImportRange(elements.importHistoryRange?.value || state.historyImportRange);
      const rangeLabel = getHistoryImportRangeLabel(selectedRange);
      const startTime = getHistoryImportStartTime(selectedRange);

      const confirmed = typeof window?.confirm === "function"
        ? window.confirm(`Import words from browser history on lod.lu (${rangeLabel})?\n\nThis only adds missing words to your vault and never removes existing words.`)
        : true;
      if (!confirmed) return;

      state.browserHistoryImporting = true;
      state.historyImportRange = selectedRange;
      renderBrowserHistoryImportAction();

      try {
        const permissionGranted = await requestBrowserHistoryPermission();
        if (!permissionGranted) {
          setSearchStatusFeedback("Browser history permission not granted.", "error");
          return;
        }

        const result = await store.importBrowserHistory({ maxResults: 20000, startTime });
        await ctx.list.renderSavedList();
        await ctx.current.refreshCurrentPage();

        const imported = Number(result?.imported) || 0;
        const scanned = Number(result?.scanned) || 0;
        const skippedExisting = Number(result?.skippedExisting) || 0;
        state.historyImportReport = {
          rangeLabel,
          imported,
          scanned,
          skippedExisting,
          ignored: Number(result?.ignored) || 0,
          addedEntries: Array.isArray(result?.addedEntries) ? result.addedEntries : []
        };
        await refreshHistoryImportState();
        renderHistoryImportReport();
        ctx.sync.scheduleSyncCapacityRefresh();

        if (imported > 0) {
          const hydrationQueued = Number(result?.hydrationQueued) || 0;
          const message = hydrationQueued > 0
            ? `Imported ${imported} new word${imported === 1 ? "" : "s"} from browser history · enriching recent entries in the background.`
            : `Imported ${imported} new word${imported === 1 ? "" : "s"} from browser history.`;
          setSearchStatusFeedback(message, "success");
          ctx.showActionFeedback(message);
        } else {
          setSearchStatusFeedback(
            `No new words found (${scanned} scanned, ${skippedExisting} already saved).`
          );
        }
      } catch {
        setSearchStatusFeedback("Could not import from browser history.", "error");
      } finally {
        state.browserHistoryImporting = false;
        renderBrowserHistoryImportAction();
        clearSearchStatusToneAfter();
      }
    }

    async function exportHtml() {
      const entries = await store.getEntries();
      const theme = document.documentElement.classList.contains("light") ? "light" : "dark";
      const html = store.buildExportHtml(entries, { theme });
      const date = new Date().toISOString().slice(0, 10);
      store.downloadTextFile(`lodvault-export-${date}.html`, html, "text/html");
      ctx.showActionFeedback("HTML export downloaded.");
    }

    async function exportAnki() {
      const entries = await store.getEntries();
      const text = store.buildAnkiExport(entries);
      const date = new Date().toISOString().slice(0, 10);
      store.downloadTextFile(`lodvault-anki-${date}.txt`, text, "text/tab-separated-values");
      ctx.showActionFeedback("Anki export downloaded.");
    }

    async function exportJson() {
      const [entries, settings, flashcardMeta] = await Promise.all([
        store.getEntries(),
        store.getSettings(),
        typeof store.getFlashcardMeta === "function" ? store.getFlashcardMeta() : Promise.resolve({})
      ]);
      const sections = await store.collectBackupSections({
        exclude: document.getElementById("export-include-lexicon")?.checked ? [] : ["lexicon"]
      });
      const json = store.buildJsonExport(entries, { settings, flashcardMeta, sections });
      const date = new Date().toISOString().slice(0, 10);
      store.downloadTextFile(`lodvault-export-${date}.json`, json, "application/json");

      if (typeof store.markPortableBackupExported === "function") {
        try {
          const reviewCount = Object.values(flashcardMeta).reduce(
            (total, card) => total + (Math.max(0, Number(card?.totalReviews) || 0)),
            0
          );
          state.portableBackupMeta = normalizePortableBackupMeta(
            await store.markPortableBackupExported({ entryCount: entries.length, reviewCount })
          );
          renderPortableBackupStatus();
          ctx.showActionFeedback("JSON backup downloaded.");
        } catch {
          // Ignore backup-status persistence failures so the download still works.
        }
      }
    }

    // Backup, restore and history import run from the Data tab, where the
    // search status is out of sight: mirror the message in the status footer.
    function setSearchStatusFeedback(message, tone = "") {
      if (message) ctx.showActionFeedback?.(message, tone === "error" ? "error" : "success");
      elements.searchStatus.textContent = message;
      elements.searchStatus.classList.remove("is-success", "is-error");

      if (tone === "success") {
        elements.searchStatus.classList.add("is-success");
      } else if (tone === "error") {
        elements.searchStatus.classList.add("is-error");
      }
    }

    function clearSearchStatusToneAfter(delayMs = 4000) {
      setTimeout(() => {
        elements.searchStatus.classList.remove("is-success", "is-error");
      }, delayMs);
    }

    return {
      refreshPortableBackupMeta,
      renderPortableBackupStatus,
      renderBrowserHistoryImportAction,
      onHistoryImportRangeChange,
      refreshHistoryImportState,
      renderHistoryImportReport,
      exportHtml,
      exportAnki,
      exportJson,
      importFromBrowserHistory
    };
  }

  globalThis.LodVaultPopupBackup = {
    create: createBackupModule
  };
})();
