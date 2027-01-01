(() => {
  // Restore-JSON page logic.
  //
  // This runs in a persistent extension tab (pages/import.html) rather than
  // the toolbar popup because Firefox unloads the browser-action popup the
  // moment a native file picker takes focus — so the popup's change handler
  // never fires and the import silently does nothing. A tab stays open across
  // the picker, so the import completes reliably in both Firefox and Chrome.
  //
  // The flow mirrors the popup's former in-popup preview: pick a file, review
  // the preview, then confirm the merge. Storage listeners in any open popup
  // or vault page refresh automatically after the import commits.

  const store = globalThis.LodVaultStore || {};
  const fileInput = document.getElementById("file-input");
  const dropzone = document.getElementById("dropzone");
  const statusEl = document.getElementById("status");
  const previewEl = document.getElementById("preview");
  const previewTitle = document.getElementById("preview-title");
  const previewSummary = document.getElementById("preview-summary");
  const previewDetails = document.getElementById("preview-details");
  const confirmBtn = document.getElementById("confirm-btn");
  const cancelBtn = document.getElementById("cancel-btn");
  const doneBtn = document.getElementById("done-btn");

  let pendingText = "";
  let pendingPreview = null;

  function setStatus(message, tone = "") {
    statusEl.textContent = message;
    statusEl.classList.add("is-visible");
    statusEl.classList.remove("is-ok", "is-err", "is-busy");
    if (tone) statusEl.classList.add(`is-${tone}`);
  }

  function clearStatus() {
    statusEl.textContent = "";
    statusEl.classList.remove("is-visible", "is-ok", "is-err", "is-busy");
  }

  function clearPreview() {
    pendingText = "";
    pendingPreview = null;
    previewEl.classList.remove("is-visible");
    if (confirmBtn) confirmBtn.disabled = false;
  }

  function buildDetailLines(preview) {
    const lines = [];
    if (preview.newIds?.length) {
      lines.push(`${preview.newIds.length} new word${preview.newIds.length === 1 ? "" : "s"} will be added.`);
    }
    if (preview.mergeIds?.length) {
      lines.push(`${preview.mergeIds.length} existing word${preview.mergeIds.length === 1 ? "" : "s"} will be merged (notes and list flags combine).`);
    }
    if (preview.restoreIds?.length) {
      lines.push(`${preview.restoreIds.length} previously deleted word${preview.restoreIds.length === 1 ? "" : "s"} will be restored.`);
    }
    if (preview.skippedCount > 0) {
      lines.push(`${preview.skippedCount} invalid record${preview.skippedCount === 1 ? "" : "s"} will be skipped.`);
    }
    if (preview.settings) {
      const parts = [];
      if ("autoMode" in preview.settings) {
        parts.push(`auto mode ${preview.settings.autoMode ? "on" : "off"}`);
      }
      if ("syncLanguages" in preview.settings) {
        parts.push(`sync languages: ${preview.settings.syncLanguages.join(", ")}`);
      }
      lines.push(`Will restore settings: ${parts.join(" · ")}.`);
    } else {
      lines.push("No settings in this backup.");
    }
    if (preview.hasFlashcardMeta) {
      lines.push(`Includes flashcard review progress (${preview.flashcardCount} word${preview.flashcardCount === 1 ? "" : "s"}).`);
    } else {
      lines.push("No flashcard review progress in this backup.");
    }
    return lines;
  }

  function renderPreview(preview) {
    previewEl.classList.add("is-visible");

    const dateLabel = preview.exportedAt && typeof store.formatWhen === "function"
      ? store.formatWhen(preview.exportedAt)
      : preview.exportedAt || "";
    previewTitle.textContent = dateLabel ? `Backup from ${dateLabel}` : "Backup file";
    previewSummary.textContent = `${preview.entryCount} valid word${preview.entryCount === 1 ? "" : "s"} in this backup. Merging never removes words from your vault.`;

    const escapeHtml = store.escapeHtml;
    const setHtml = store.setHtml;

    setHtml(previewDetails, buildDetailLines(preview)
      .map((line) => `<li>${escapeHtml(line)}</li>`)
      .join(""));

    confirmBtn.disabled = false;
    confirmBtn.classList.remove("is-hidden");
    cancelBtn.textContent = "Cancel";
  }

  function renderCompleted(preview, result) {
    previewEl.classList.add("is-visible");
    const importedCount = Number(result?.imported) || 0;
    const extras = [];
    if (preview.settings) extras.push("Settings restored.");
    if (preview.hasFlashcardMeta) extras.push("Review progress merged.");
    previewTitle.textContent = "Import complete";
    previewSummary.textContent = `Imported ${importedCount} word${importedCount === 1 ? "" : "s"}.${extras.length ? ` ${extras.join(" ")}` : ""}`;
    store.setHtml(previewDetails, "");
    confirmBtn.classList.add("is-hidden");
    cancelBtn.classList.add("is-hidden");
    doneBtn.classList.add("is-visible");
    setStatus("Import complete. You can close this tab.", "ok");
  }

  async function handleFile(file) {
    if (!file) return;

    clearPreview();
    clearStatus();

    if (typeof store.previewJsonImport !== "function") {
      setStatus("Import is unavailable in this build.", "err");
      return;
    }

    setStatus(`Reading "${file.name}"…`, "busy");

    try {
      const text = await file.text();
      const preview = await store.previewJsonImport(text);
      if (!preview) {
        throw new Error("Could not read that file as a LODVault backup.");
      }
      pendingText = text;
      pendingPreview = preview;
      clearStatus();
      renderPreview(preview);
    } catch (error) {
      clearPreview();
      const reason = error?.message || String(error || "Could not read that file.");
      setStatus(reason, "err");
    } finally {
      fileInput.value = "";
    }
  }

  async function confirmImport() {
    if (!pendingText || !pendingPreview) return;

    const preview = pendingPreview;
    confirmBtn.disabled = true;
    setStatus("Merging backup…", "busy");

    try {
      const importFn = typeof store.importJson === "function"
        ? store.importJson
        : store.importJsonDirect;
      if (typeof importFn !== "function") {
        throw new Error("Import is unavailable in this build.");
      }
      const result = await importFn.call(store, pendingText);
      pendingText = "";
      pendingPreview = null;
      renderCompleted(preview, result);
    } catch (error) {
      confirmBtn.disabled = false;
      const reason = error?.message || String(error || "Could not import that JSON file.");
      setStatus(reason, "err");
    }
  }

  function cancelImport() {
    clearPreview();
    clearStatus();
  }

  // File picker via click on the dropzone.
  dropzone.addEventListener("click", () => fileInput.click());
  dropzone.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      fileInput.click();
    }
  });
  fileInput.addEventListener("change", () => {
    handleFile(fileInput.files?.[0]);
  });

  // Drag-and-drop: the tab stays open, so this is a reliable alternative to
  // the file picker and works identically across browsers.
  dropzone.addEventListener("dragover", (event) => {
    event.preventDefault();
    dropzone.classList.add("is-over");
  });
  dropzone.addEventListener("dragleave", () => {
    dropzone.classList.remove("is-over");
  });
  dropzone.addEventListener("drop", (event) => {
    event.preventDefault();
    dropzone.classList.remove("is-over");
    const file = event.dataTransfer?.files?.[0];
    if (file) handleFile(file);
  });

  confirmBtn.addEventListener("click", confirmImport);
  cancelBtn.addEventListener("click", cancelImport);
  doneBtn.addEventListener("click", () => {
    if (typeof chrome?.tabs?.getCurrent === "function") {
      chrome.tabs.getCurrent().then((tab) => {
        if (tab?.id && typeof chrome.tabs.remove === "function") {
          return chrome.tabs.remove(tab.id);
        }
      }).catch(() => {});
    }
  });
})();
